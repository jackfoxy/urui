'use strict';

// Live previews, against urui-fixture-live: the `note` store previews its
// md and txt tabs in the result pane as they are typed, over the app's
// own content, which a hoon tab (no previewer) leaves showing.  A live md
// preview asks the file wire to render, shares and keeps renders, draws
// the client's Markdown when the wire refuses, and stops asking after a
// 400.

const assert = require('node:assert/strict');

const {fileWire} = require('./support.js');

module.exports = async (env) => {
  const {elements, descendants} = env;
  const fixture = env.window.uruiLiveFixture;
  assert.equal(fixture?.ready, true);
  const {runtime, previewing} = fixture;
  const docs = runtime.documents;
  const el = (id) => elements[`#${id}`];
  const {take, answer, entries} = fileWire(env);
  const host = el('live-preview');
  const band = el('result-pane-body');
  const session = el('note-editor').aceSession;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    for (let wait = 0; wait < 4; wait += 1) await env.tick();
  };
  const view = (className) => descendants(host).find((node) => {
    return node.className === className;
  });
  const shown = (className) => view(className) && !view(className).hidden;
  const pending = () => env.requests.map((request) => {
    return JSON.parse(request.options.body);
  });
  //  answers every browse, leaving any render parked
  const browse = async () => {
    await settle();
    for (const request of [...env.requests]) {
      if (JSON.parse(request.options.body).op !== 'browse') continue;
      env.requests.splice(env.requests.indexOf(request), 1);
      await answer(request, entries());
    }
  };
  const type = (text) => session.insert({row: 0, column: 0}, text);

  // ---- start: an md draft previews live, asking the wire --------------
  await browse();
  const first = docs.active('note');
  assert.equal(first.text, '');
  assert.equal(host.hidden, false);
  assert.equal(band.classList.contains('live-previewing'), true);
  assert.deepEqual(previewing.at(-1), [true, undefined]);
  let sent = await take();
  assert.deepEqual(JSON.parse(sent.options.body), {op: 'markdown', text: ''});
  await answer(sent, {ok: true, html: ''});
  assert.equal(shown('markdown-view'), true);

  // ---- typing renders after the debounce, through the wire ------------
  type('# Live');
  assert.deepEqual(pending(), [], 'nothing before the debounce');
  await settle();
  sent = await take();
  assert.deepEqual(JSON.parse(sent.options.body),
    {op: 'markdown', text: '# Live'});
  await answer(sent, {ok: true, html: '<h1>Live</h1>'});
  assert.equal(view('markdown-view').innerHTML, '<h1>Live</h1>');

  // ---- a kept render is not asked for again ----------------------------
  docs.update('note', first.id, {text: '# Live'});
  await settle();
  assert.deepEqual(pending(), []);
  assert.equal(view('markdown-view').innerHTML, '<h1>Live</h1>');

  // ---- a refusal draws the client's Markdown ---------------------------
  type('# Refused\n\n');
  await settle();
  await answer(await take(), {ok: false, error: {code: 'unprocessable',
    message: 'Markdown could not be rendered'}}, 422);
  await settle();
  const heading = descendants(view('markdown-view'))
    .find((node) => node.localName === 'h1');
  assert(heading, 'the client drew the heading');

  // ---- after a 400 the wire is not asked again --------------------------
  type('y');
  await settle();
  await answer(await take(), {ok: false, error: {code: 'bad-request',
    message: 'unknown op'}}, 400);
  type('z');
  await settle();
  assert.deepEqual(pending(), [], 'no render after a 400');
  assert(descendants(view('markdown-view'))
    .some((node) => node.localName === 'h1'));

  // ---- a txt tab previews as text, following typing --------------------
  const text = docs.create('note', {focus: true, mark: 'txt'});
  assert.equal(docs.active('note').id, text.id);
  assert.equal(host.hidden, false);
  assert.deepEqual(previewing.at(-1), [true, 'txt']);
  assert.equal(shown('text-view'), true);
  assert.equal(shown('markdown-view'), false);
  assert.equal(view('text-view').textContent, 'plain');
  type('more ');
  assert.equal(view('text-view').textContent, 'plain');
  await settle();
  assert.equal(view('text-view').textContent, 'more plain');
  //  what urui does not see change is drawn again on request
  docs.active('note').text = 'changed elsewhere';
  docs.previews.refresh('note');
  assert.equal(view('text-view').textContent, 'changed elsewhere');

  // ---- a hoon tab has no previewer: the app's content shows ------------
  docs.create('note', {focus: true, mark: 'hoon'});
  assert.equal(host.hidden, true);
  assert.equal(band.classList.contains('live-previewing'), false);
  assert.deepEqual(previewing.at(-1), [false, 'hoon']);
  type('!');
  await settle();
  assert.deepEqual(pending(), []);

  // ---- back to the txt tab: live again ----------------------------------
  docs.select('note', text.id);
  assert.equal(host.hidden, false);
  assert.equal(band.classList.contains('live-previewing'), true);
  assert.equal(shown('text-view'), true);
  assert.deepEqual(previewing.at(-1), [true, 'txt']);
};
