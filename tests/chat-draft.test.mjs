import test from 'node:test';
import assert from 'node:assert/strict';
import { addChatDraftLine, readChatDrafts } from '../lib/chat-draft.mjs';

test('chat draft merges identical catalogue units and keeps different units separate', () => {
  const pcs = { id: 'p', unit: 'pcs' };
  const box = { id: 'p', unit: 'box' };
  const lines = addChatDraftLine(addChatDraftLine(addChatDraftLine([], pcs), box), pcs);
  assert.deepEqual(lines, [{ ...pcs, qty: '2' }, { ...box, qty: '1' }]);
  assert.equal(addChatDraftLine(lines, { id: 'q', unit: 'pcs' }, 2), lines);
});

test('resume keeps submission IDs scoped to the selected conversation', () => {
  const draft = { id: 'order-id', message: 'message-id', lines: [{ id: 'p', unit: 'box', qty: '1' }] };
  const storage = new Map([['account:store:first', JSON.stringify({ quote: draft })]]);
  const scoped = { getItem: (key) => storage.get(key) };
  assert.deepEqual(readChatDrafts(scoped, 'account:store:first'), { quote: draft });
  assert.deepEqual(readChatDrafts(scoped, 'account:store:other'), {});
});
