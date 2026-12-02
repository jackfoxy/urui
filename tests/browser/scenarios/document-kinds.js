'use strict';

// New documents by kind, against urui-fixture-docs: `page` declares two
// kinds, Markdown and text, so `+` opens the kind menu; a draft keeps its
// mark through a session restore and its first save; text edits in its
// own Ace mode, Markdown in the host's; `kinds()` narrows the menu, and with one kind left `+`
// makes it at once.

const assert = require('node:assert/strict');

const {fileWire} = require('./support.js');

module.exports = async (env) => {
  const {elements, descendants} = env;
  const fixture = env.window.uruiDocsFixture;
  assert.equal(fixture?.ready, true);
  const {runtime} = fixture;
  const docs = runtime.documents;
  const el = (id) => elements[`#${id}`];
  const {reply, entries} = fileWire(env);
  const stored = () => JSON.parse(env.saved.get(env.sessionKey));
  const add = () => descendants(el('editor-pane-document-tabs'))
    .find((node) => node.className === 'document-tab-add');
  const menu = el('document-kind-menu');
  const session = el('page-editor').aceSession;

  // ---- start: one plain draft, at the store's first mark -----------------
  await reply(entries());
  await reply(entries());
  const plain = docs.active('page');
  assert.equal(plain.mark, undefined);
  assert.equal(plain.text, '');

  // ---- `+` with two kinds opens the menu; again closes it ----------------
  assert.equal(add().getAttribute('aria-haspopup'), 'menu');
  add().listeners.click({});
  assert.equal(menu.hidden, false);
  assert.deepEqual(menu.children.map((item) => item.textContent),
    ['Markdown', 'Text']);
  assert.deepEqual(menu.children.map((item) => item.dataset.mark),
    ['md', 'txt']);
  assert(menu.children.every((item) => {
    return item.getAttribute('role') === 'menuitem';
  }));
  add().listeners.click({});
  assert.equal(menu.hidden, true);

  // ---- a kind makes a draft with its mark and starter --------------------
  add().listeners.click({});
  menu.children[1].listeners.click();
  assert.equal(menu.hidden, true);
  const text = docs.active('page');
  assert.notEqual(text.id, plain.id);
  assert.equal(text.mark, 'txt');
  assert.equal(text.text, 'notes');
  assert.equal(session.mode, 'ace/mode/plain_text', 'txt has its mode');
  //  the txt previewer is live only: no source/preview toggle for text
  assert.equal(el('page-display').hidden, true);

  add().listeners.click({});
  menu.children[0].listeners.click();
  const markdown = docs.active('page');
  assert.equal(markdown.mark, 'md');
  assert.equal(markdown.text, '# New page');
  assert.equal(session.mode, 'ace/mode/text', 'md keeps the host mode');
  assert.equal(el('page-display').hidden, false);

  // ---- a draft's mark survives a session restore; a forged one drops -----
  runtime.session.save();
  const record = stored();
  assert.equal(record.pageTabs.find((tab) => tab.id === text.id).mark, 'txt');
  record.pageTabs.find((tab) => tab.id === markdown.id).mark = 'exe';
  env.saved.set(env.sessionKey, JSON.stringify(record));
  runtime.session.load();
  assert.equal(docs.get('page', text.id).mark, 'txt');
  assert.equal(docs.get('page', markdown.id).mark, undefined);

  // ---- the first save takes the draft's mark, and the dialog shows it ----
  docs.select('page', text.id);
  assert.equal(session.mode, 'ace/mode/plain_text');
  const saving = docs.save('page');
  await env.tick();
  assert.equal(el('urui-file-dialog').hidden, false);
  assert.equal(el('urui-file-dialog-mark').value, 'txt');
  await reply(entries());
  el('urui-file-dialog-path').value = 'notes/today';
  el('urui-file-dialog-confirm').onclick();
  const sent = await reply({ok: true, hash: '0v1'});
  assert.equal(sent.op, 'save');
  assert.deepEqual(sent.path, ['pages', 'notes', 'today', 'txt']);
  await saving;
  await reply(entries(['pages', 'notes', 'today', 'txt']));
  await reply(entries());
  assert.deepEqual(docs.active('page').path, ['pages', 'notes', 'today', 'txt']);

  // ---- `kinds()` narrows; with one left, `+` makes it at once ------------
  env.window.uruiDocsKinds = ['md'];
  const before = docs.list('page').length;
  add().listeners.click({});
  assert.equal(menu.hidden, true, 'one kind needs no menu');
  assert.equal(docs.list('page').length, before + 1);
  assert.equal(docs.active('page').mark, 'md');
  assert.equal(docs.active('page').text, '# New page');

  // ---- closeWhere closes the tabs it names ------------------------------
  const closed = await docs.closeWhere('page', (tab) => tab.mark === 'md');
  assert.equal(closed, 1);
  assert(!docs.list('page').some((tab) => tab.mark === 'md' && !tab.path));
};
