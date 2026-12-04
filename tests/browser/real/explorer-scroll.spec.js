const {test, expect} = require('@playwright/test');
const {installBackend} = require('./fixtures/backend.js');

//  A docs tab keeps where its page was scrolled: returning to it,
//  reopening it once closed, and restoring it with the session all land
//  where the user left it.
function tallPage(title) {
  const lines = Array.from({length: 200}, (_, at) => `<p>line ${at}</p>`);
  return [
    `<!doctype html><title>Fixture / ${title}</title>`,
    //  as %docs styles its pages
    '<style>html { scroll-behavior: smooth; }',
    ' body { min-height: 100vh; }</style>',
    ...lines
  ].join('');
}

async function openDocs(tab, name) {
  await tab.locator('#help').click();
  await tab.getByRole('link', {name, exact: true}).click();
  await expect(tab.locator('.docs-tab', {hasText: name}))
    .toHaveAttribute('aria-selected', 'true');
}

//  the frame in the panel the named tab controls
async function scrollOf(tab, name) {
  const panel = await tab.locator('.docs-tab', {hasText: name})
    .getAttribute('aria-controls');
  return tab.locator(`#${panel} iframe`)
    .evaluate((frame) => frame.contentWindow.scrollY);
}

test('docs tabs keep their scroll position', async ({page: tab}) => {
  await installBackend(tab, {
    docs: {
      toc: '/users-guide/md    Users Guide\n/reference/md    Reference',
      pagesGlob: '**/docs/d/**',
      pages: (url) => tallPage(
        url.includes('reference') ? 'Reference' : 'Users Guide'
      )
    }
  });
  await tab.goto('/apps/urui-fixture/');
  await openDocs(tab, 'Users Guide');
  await expect(tab.frameLocator('.docs-explorer-frame:visible')
    .locator('p').first()).toBeVisible();
  await tab.locator('.docs-explorer-frame:visible')
    .evaluate((frame) => frame.contentWindow.scrollTo(0, 600));
  expect(await scrollOf(tab, 'Users Guide')).toBe(600);

  await openDocs(tab, 'Reference');
  await expect(tab.frameLocator('.docs-explorer-frame:visible')
    .locator('p').first()).toBeVisible();
  await tab.locator('.docs-tab', {hasText: 'Users Guide'}).click();
  await expect.poll(() => scrollOf(tab, 'Users Guide')).toBe(600);

  //  collapsing the explorer hides the panel as well
  await tab.locator('#explorer-collapse').click();
  await tab.locator('#explorer-collapse').click();
  await expect.poll(() => scrollOf(tab, 'Users Guide')).toBe(600);

  //  a closed tab reopened from the help keeps its place too
  await tab.locator('.docs-tab-control', {hasText: 'Users Guide'})
    .locator('.docs-tab-close').click();
  await openDocs(tab, 'Users Guide');
  await expect.poll(() => scrollOf(tab, 'Users Guide')).toBe(600);

  //  a restored session loads the page afresh at the same place
  await tab.locator('.docs-tab', {hasText: 'Reference'}).click();
  await tab.evaluate(() => window.uruiFixture.runtime.session.save());
  await tab.reload();
  await tab.locator('.docs-tab', {hasText: 'Users Guide'}).click();
  await expect.poll(() => scrollOf(tab, 'Users Guide')).toBe(600);
});

//  A reference scrolls its own panel; following its source's edits, a
//  switch away and back, and a reload all keep the reader's place.
test('reference tabs keep their scroll position', async ({page: tab}) => {
  const source = Array.from({length: 300}, (_, at) => `// line ${at}`)
    .join('\n');
  await installBackend(tab, {});
  await tab.addInitScript((text) => {
    window.__URUI_BROWSER_TEST__ = {
      acePlatform: 'win',
      keyboardLayout: 'en-US'
    };
    if (localStorage.getItem('urui-fixture.session.v1')) return;
    localStorage.setItem('urui-fixture.session.v1', JSON.stringify({
      version: 1,
      textTabs: [{id: 'text-1', path: null, draft: 'Untitled', text}],
      activeTextTabId: 'text-1',
      nextTextTab: 2
    }));
  }, source);
  await tab.goto('/apps/urui-fixture/');
  await tab.locator('#text-ref').click();
  const panel = tab.locator('.ref-explorer-panel');
  await expect(tab.locator('.ref-source')).toContainText('// line 299');
  const scrollTop = () => panel.evaluate((node) => node.scrollTop);
  await panel.evaluate((node) => { node.scrollTop = 900; });
  expect(await scrollTop()).toBe(900);

  await tab.evaluate(() => {
    const editor = window.__URUI_EDITOR_TEST__;
    editor.replaceRange(editor.getSource().length, editor.getSource().length,
      '\n// synced');
  });
  await expect(tab.locator('.ref-source')).toContainText('// synced');
  expect(await scrollTop()).toBe(900);

  await tab.locator('#text-files-tab').click();
  await tab.locator('.ref-tab').click();
  await expect.poll(scrollTop).toBe(900);

  await tab.evaluate(() => window.uruiFixture.runtime.session.save());
  await tab.reload();
  await expect(tab.locator('.ref-tab')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(scrollTop).toBe(900);
});
