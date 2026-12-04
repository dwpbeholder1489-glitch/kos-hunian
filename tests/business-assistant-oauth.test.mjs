// Aturan OAuth Asisten Bisnis (ChatGPT + Claude): node --test tests/business-assistant-oauth.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeParams, callback, clientByRedirect, clientMetadata, CLIENTS, resource, tokenParams } from '../lib/assistantOAuth.js';

const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const CHATGPT = 'https://chatgpt.com/connector_platform_oauth_redirect';
const challenge = 'a'.repeat(43);
const auth = (extra) => new URLSearchParams({ response_type: 'code', code_challenge_method: 'S256', code_challenge: challenge, state: 'xyz', ...extra });

test('registrasi hanya untuk callback ChatGPT dan Claude yang persis', () => {
  assert.equal(clientByRedirect([CLAUDE]), 'prasara-claude');
  assert.equal(clientByRedirect([CHATGPT]), 'prasara-chatgpt');
  assert.equal(clientByRedirect(['https://evil.example/cb']), null);
  assert.equal(clientByRedirect([CLAUDE, 'https://evil.example/cb']), null);
  assert.equal(clientByRedirect([CLAUDE, CHATGPT]), null);
  assert.equal(clientByRedirect('https://claude.ai/api/mcp/auth_callback'), null);
  const meta = clientMetadata('prasara-claude');
  assert.deepEqual(meta.redirect_uris, [CLAUDE]);
  assert.equal(meta.token_endpoint_auth_method, 'none');
  assert.ok(meta.grant_types.includes('refresh_token'));
});

test('otorisasi: klien, callback, PKCE, resource, scope', () => {
  const ok = authorizeParams(auth({ client_id: 'prasara-claude', redirect_uri: CLAUDE, resource: resource(), scope: 'reports:read drafts:write' }));
  assert.equal(ok.client.key, 'claude');
  assert.ok(authorizeParams(auth({ client_id: 'prasara-claude', redirect_uri: CLAUDE })), 'resource boleh tidak dikirim');
  assert.equal(authorizeParams(auth({ client_id: 'prasara-claude', redirect_uri: CHATGPT })), null, 'callback klien lain ditolak');
  assert.equal(authorizeParams(auth({ client_id: 'prasara-claude', redirect_uri: CLAUDE, resource: 'https://evil.example/mcp' })), null);
  assert.equal(authorizeParams(auth({ client_id: 'prasara-claude', redirect_uri: CLAUDE, scope: 'admin' })), null);
  assert.equal(authorizeParams(auth({ client_id: 'prasara-claude', redirect_uri: CLAUDE, code_challenge_method: 'plain' })), null);
  assert.equal(authorizeParams(auth({ client_id: 'lain', redirect_uri: CLAUDE })), null);
  const url = new URL(callback(CLIENTS['prasara-claude'], 'xyz', { code: 'c' }));
  assert.equal(url.origin + url.pathname, CLAUDE);
  assert.equal(url.searchParams.get('state'), 'xyz');
  assert.ok(url.searchParams.get('iss'));
});

test('token: tukar kode & refresh terikat klien', () => {
  const code = tokenParams(new URLSearchParams({ grant_type: 'authorization_code', client_id: 'prasara-claude', redirect_uri: CLAUDE, code: 'x', code_verifier: 'y' }));
  assert.equal(code.rpc, 'assistant_oauth_exchange');
  assert.equal(code.args.p_client, 'claude');
  assert.equal(tokenParams(new URLSearchParams({ grant_type: 'authorization_code', client_id: 'prasara-claude', redirect_uri: CHATGPT, code: 'x' })), null);
  const refresh = tokenParams(new URLSearchParams({ grant_type: 'refresh_token', client_id: 'prasara-chatgpt', refresh_token: 'r' }));
  assert.deepEqual(refresh, { rpc: 'assistant_oauth_refresh', args: { p_refresh: 'r', p_client: 'chatgpt' } });
  assert.equal(tokenParams(new URLSearchParams({ grant_type: 'client_credentials', client_id: 'prasara-claude' })), null);
  assert.equal(tokenParams(null), null);
});
