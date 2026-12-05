import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribeChatUpdates } from '../lib/chat-realtime.mjs';

test('an unavailable chat WebSocket leaves polling free to run', () => {
  const removed = [];
  const channel = {
    on() { return this; },
    subscribe() { throw new Error('WebSocket not available'); },
  };
  const stop = subscribeChatUpdates({
    channel: () => channel,
    removeChannel(previous) { removed.push(previous); return Promise.reject(new Error('Channel closed')); },
  }, 'inbox', () => {});
  stop();
  assert.deepEqual(removed, [channel]);
});

test('chat remount creates an independent channel while previous cleanup is pending', () => {
  const channels = [];
  const client = {
    channel(topic) {
      const channel = {
        topic,
        on(_type, filter, callback) { Object.assign(this, { filter, callback }); return this; },
        subscribe() { return this; },
      };
      channels.push(channel);
      return channel;
    },
    removeChannel: () => new Promise(() => {}),
  };
  let updates = 0;
  const listen = () => subscribeChatUpdates(client, 'room', () => { updates++; }, 'thread-id');
  listen()();
  const stop = listen();
  assert.notEqual(channels[0].topic, channels[1].topic);
  assert.equal(channels[1].filter.filter, 'conversation_id=eq.thread-id');
  channels[0].callback();
  channels[1].callback();
  assert.equal(updates, 1);
  stop();
});
