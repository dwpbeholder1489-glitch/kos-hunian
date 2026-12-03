import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentProfilePhoto } from '../lib/profile-photo.mjs';

const jpg = (name, url) => ({ name, mime: 'image/jpeg', url });

test('an existing participant photograph remains compatible', () => {
  assert.equal(currentProfilePhoto([jpg('foto-peserta.jpg', '/old')], 'bb_record'), '/old');
});

test('replacement uses the newest signed portrait, ignoring unrelated files', () => {
  const attachments = [jpg('foto-peserta.jpg', '/old'), jpg('foto-peserta.jpg', '/new'),
    jpg('foto-peserta.jpg', null), jpg('homework.jpg', '/homework'),
    { name: 'foto-peserta.jpg', mime: 'application/pdf', url: '/pdf' }];
  assert.equal(currentProfilePhoto(attachments, 'bb_record'), '/new');
  assert.equal(currentProfilePhoto(attachments, 'edu_instructor'), null);
});

test('instructor uses its own avatar name and an empty list falls back', () => {
  assert.equal(currentProfilePhoto([jpg('foto-pengajar.jpg','/teacher')], 'edu_instructor'), '/teacher');
  assert.equal(currentProfilePhoto([], 'edu_instructor'), null);
  assert.equal(currentProfilePhoto(undefined, 'edu_instructor'), null);
  assert.equal(currentProfilePhoto([], 'product'), null);
});
