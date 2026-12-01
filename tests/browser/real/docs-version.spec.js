const {test, expect} = require('@playwright/test');
const {installBackend} = require('./fixtures/backend.js');

//  `x-docs-version` on doc.toc versions every page address, so a reload
//  after the documentation changes cannot be answered from a cache.
const page = [
  '<!doctype html><title>Fixture / Users Guide</title>',
  '<p id="top">guide</p>',
  '<a id="inside" href="/docs/d/urui-fixture/reference/syntax">syntax</a>',
  '<a id="anchor" href="#top">top</a>',
  '<a id="outside" href="https://example.invalid/">elsewhere</a>'
].join('');

test('doc.toc versions docs page addresses', async ({page: tab}) => {
  const state = {version: '0v1', urls: []};
  await installBackend(tab, {
    docs: {
      version: () => state.version,
      pagesGlob: '**/docs/d/**',
      pages: (url) => {
        state.urls.push(new URL(url).pathname + new URL(url).search);
        return page;
      }
    }
  });
  await tab.goto('/apps/urui-fixture/');
  await tab.locator('#help').click();
  await expect(tab.getByRole('link', {name: 'Users Guide', exact: true}))
    .toHaveAttribute('href', '/docs/d/urui-fixture/users-guide?v=0v1');
  await tab.getByRole('link', {name: 'Users Guide', exact: true}).click();
  const frame = tab.locator('.docs-explorer-frame:visible');
  await expect(frame)
    .toHaveAttribute('src', '/docs/d/urui-fixture/users-guide?v=0v1');
  const inner = tab.frameLocator('.docs-explorer-frame:visible');
  await expect(inner.locator('#inside'))
    .toHaveAttribute('href', /\/reference\/syntax\?v=0v1$/);
  expect(await inner.locator('#anchor').evaluate((link) => link.search))
    .toBe('?v=0v1');
  await expect(inner.locator('#outside'))
    .toHaveAttribute('href', 'https://example.invalid/');
  expect(state.urls).toEqual(['/docs/d/urui-fixture/users-guide?v=0v1']);

  //  an update: the next load reads a new version and refetches the page
  state.version = '0v2';
  await tab.evaluate(() => window.uruiFixture.runtime.session.save());
  await tab.reload();
  await expect(tab.locator('.docs-tab')).toHaveCount(1);
  await tab.locator('.docs-tab-control').click();
  await expect(tab.locator('.docs-explorer-frame:visible'))
    .toHaveAttribute('src', '/docs/d/urui-fixture/users-guide?v=0v2');
  await expect.poll(() => state.urls.at(-1))
    .toBe('/docs/d/urui-fixture/users-guide?v=0v2');
});
