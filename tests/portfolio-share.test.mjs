import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTFOLIO, linkShareData, shareLink, shareImage } from '../lib/portfolio-share.mjs';

test('portfolio uses the official public URL and actual metadata', () => {
  assert.equal(linkShareData().url, 'https://dewo-prakoso.vercel.app');
  assert.equal(linkShareData().title, 'Dewo Prakoso Efendi — Portofolio');
  assert.match(PORTFOLIO.image, /\.jpg$/);
});
test('link uses native sharing and does not copy on cancellation', async () => {
  let data;
  assert.equal(await shareLink({ share: async d => { data = d; } }), 'shared');
  assert.deepEqual(data, linkShareData());
  assert.equal(await shareLink({ share: async () => { throw { name: 'AbortError' }; }, clipboard: { writeText: () => assert.fail() } }), 'cancelled');
});
test('link falls back to clipboard and manual when denied', async () => {
  let value;
  assert.equal(await shareLink({ clipboard: { writeText: async v => { value = v; } } }), 'copied');
  assert.equal(value, PORTFOLIO.url);
  assert.equal(await shareLink({ clipboard: { writeText: async () => { throw Error(); } } }), 'manual');
});
test('image is native-shared with the real link; unsupported/cancelled do not send', async () => {
  const file = { name: PORTFOLIO.filename };
  let actual;
  assert.equal(await shareImage({ canShare: d => d.files[0] === file, share: async d => { actual = d; } }, file), 'shared');
  assert.deepEqual(actual.files, [file]);
  assert.match(actual.text, /https:\/\/dewo-prakoso\.vercel\.app/);
  assert.equal(await shareImage({}, file), 'download');
  assert.equal(await shareImage({ canShare: () => false, share: () => assert.fail() }, file), 'download');
  assert.equal(await shareImage({ canShare: () => true, share: async () => { throw { name: 'AbortError' }; } }, file), 'cancelled');
});
