"""Manual source sync and checksum-based drift reporting (no watcher)."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
STATE = ".urui-sync.json"
ACE = (
    "ace.js", "theme-github.js", "theme-monokai.js", "ext-beautify.js",
    "ext-prompt.js", "ext-searchbox.js", "ext-settings-menu.js",
    "keybinding-vim.js", "license.txt", "README.md",
)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def manifest():
    # sur/markdown is the vendored parser's, which lib/markdown imports
    paths = ["desk/sur/urui.hoon", "desk/sur/markdown.hoon"]
    paths += [p.relative_to(ROOT).as_posix()
              for p in sorted((ROOT / "desk/lib").glob("*.hoon"))
              if p.name != "test.hoon"]
    # The suites for those libraries, which a consumer vendors too.  They
    # were left out once, and a $shortcut field added in urui then broke
    # every consumer's desk build while --strict still reported in sync.
    #
    # The glob is `urui-*` on purpose: a consumer that needs a test case
    # of its own puts it in a consumer-named file beside these, which is
    # never synced and never checked against urui.
    paths += [p.relative_to(ROOT).as_posix()
              for p in sorted((ROOT / "desk/tests/lib").glob("urui-*.hoon"))]
    # Assets and browser support activate when their extraction lands.
    if (ROOT / "desk/web/ace/ace.js").is_file():
        paths += ["desk/web/ace/" + name for name in ACE]
    if (ROOT / "tests/browser/doubles/index.js").is_file():
        paths += [p.relative_to(ROOT).as_posix() for p in sorted(
            (ROOT / "tests/browser/doubles").rglob("*")) if p.is_file()]
    # Documentation with one source: the Ace reference is generated
    # from the manifest the gate reads, and the policy and dialog
    # contracts are the same in every app.  An app's own
    # keyboard/<app>-keys.md is not synced -- its prose is its own, and
    # only the chord table inside it is generated.
    for shared in ("desk/doc/keyboard/ace-keys.md",
                   "desk/doc/keyboard/key-policy.md",
                   "desk/doc/keyboard/modal-keys.md"):
        if (ROOT / shared).is_file():
            paths.append(shared)
    # The conflict gate and the two keymap manifests it reads.  Not the
    # exceptions file: each app justifies its own collisions.
    for shared in ("tests/browser/ace-win-linux-shortcuts.json",
                   "tests/browser/vim-chords.json",
                   "tests/browser/chords.js",
                   "tests/browser/shortcut-conflicts.test.js"):
        if (ROOT / shared).is_file():
            paths.append(shared)
    return paths


def read_state(dest):
    """The last sync's checksums and urui revision.

    The current file is {"revision": ..., "files": {path: sha256}}; an
    older one is the bare {path: sha256} map, with no revision.
    """
    path = dest / STATE
    data = json.loads(path.read_text()) if path.exists() else {}
    if isinstance(data.get("files"), dict):
        return data["files"], data.get("revision")
    return data, None


def revision():
    """urui's commit, with -dirty for uncommitted changes; None off git."""
    def git(*args):
        return subprocess.run(
            ["git", "-C", str(ROOT), *args],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
    try:
        head = git("rev-parse", "HEAD")
        dirty = git("status", "--porcelain")
    except (OSError, subprocess.CalledProcessError):
        return None
    return head + ("-dirty" if dirty else "")


def destination(dest, relative):
    path = Path(relative)
    if path.is_absolute() or ".." in path.parts:
        raise ValueError(f"invalid managed path: {relative}")
    target = dest / relative
    # Do not follow a consumer directory link into another checkout.
    for parent in target.parents:
        if parent == dest:
            break
        if parent.is_symlink():
            raise ValueError(f"symlinked destination directory: {parent}")
    return target


def symlinks(root):
    found = []
    for directory, directories, files in os.walk(root, followlinks=False):
        base = Path(directory)
        for name in directories + files:
            path = base / name
            if path.is_symlink():
                found.append(path.relative_to(root).as_posix())
    return sorted(found)


def synchronize(dest, paths):
    checksums = {}
    for relative in paths:
        source = ROOT / relative
        if source.is_symlink() or not source.is_file():
            raise ValueError(f"source must be a regular file: {source}")
        checksums[relative] = digest(source)
        destination(dest, relative)
    previous, _ = read_state(dest)
    removed = []
    for relative in sorted(set(previous) - set(paths)):
        target = destination(dest, relative)
        if target.is_symlink() or (target.exists() and (
                not target.is_file() or digest(target) != previous[relative])):
            raise ValueError(f"removed source has local changes: {relative}")
        if target.exists():
            removed.append(target)
    # Convert only the previously linked files in the active manifest.
    for relative in paths:
        target = destination(dest, relative)
        if target.is_symlink():
            target.unlink()
    (ROOT / "bin/sync-manifest.txt").write_text("\n".join(paths) + "\n")
    subprocess.run([
        "rsync", "-a", "--checksum", "--files-from=" + str(
            ROOT / "bin/sync-manifest.txt"), str(ROOT) + "/", str(dest) + "/",
    ], check=True)
    for relative, expected in checksums.items():
        target = dest / relative
        if target.is_symlink() or digest(target) != expected:
            raise ValueError(f"sync verification failed: {relative}")
    # Only prior manifest entries may be removed, never neighboring files.
    for target in removed:
        target.unlink()
    # Content hashes identify the files; the revision names their source.
    # Pinning a revision stays a consumer decision.
    source = revision()
    with tempfile.NamedTemporaryFile(mode="w", dir=dest, delete=False) as out:
        temporary = Path(out.name)
        json.dump({"revision": source, "files": checksums}, out,
                  indent=2, sort_keys=True)
        out.write("\n")
    os.replace(temporary, dest / STATE)
    print(f"synced {len(paths)} files into {dest} from urui {source}")


def verify(dest, paths, strict, quiet, all_symlinks):
    previous, source = read_state(dest)
    if not quiet:
        print(f"{'revision':16} {source or 'unrecorded'}")
    failed = False
    for relative in sorted(set(paths) | set(previous)):
        source, target = ROOT / relative, destination(dest, relative)
        current = digest(source) if source.is_file() else None
        actual = digest(target) if target.is_file() else None
        if target.is_symlink():
            status = "modified-locally"
        elif actual is None:
            status = "missing"
        elif current is not None and actual == current:
            status = "in-sync"
        elif actual == previous.get(relative):
            status = "stale"
        else:
            status = "modified-locally"
        failed |= status != "in-sync"
        if not quiet or status != "in-sync":
            print(f"{status:16} {relative}")
    # A managed path, or a directory above one, that is a link already
    # failed above.  Strict also rejects links in the packaged desk; the
    # rest of the checkout (node_modules/.bin, say) is not shipped.
    if strict:
        scope = dest if all_symlinks else dest / "desk"
        prefix = "" if all_symlinks else "desk/"
        for relative in symlinks(scope) if scope.is_dir() else []:
            failed = True
            print(f"{'symlink':16} {prefix}{relative}")
    return int(strict and failed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=("sync", "verify"))
    parser.add_argument("--dest", type=Path, default=Path.cwd())
    parser.add_argument("--strict", action="store_true")
    parser.add_argument("--quiet", action="store_true")
    parser.add_argument(
        "--all-symlinks", action="store_true",
        help="with --strict, reject links anywhere in the checkout")
    args = parser.parse_args()
    dest = args.dest.resolve()
    if dest == ROOT or ROOT in dest.parents or dest in ROOT.parents:
        parser.error("destination must be a separate consumer checkout")
    if not dest.is_dir():
        parser.error(f"destination not found: {dest}")
    try:
        paths = manifest()
        if args.operation == "sync":
            synchronize(dest, paths)
            return 0
        return verify(dest, paths, args.strict, args.quiet,
                      args.all_symlinks)
    except (OSError, ValueError, subprocess.CalledProcessError) as cause:
        parser.exit(1, f"{cause}\n")


if __name__ == "__main__":
    raise SystemExit(main())
