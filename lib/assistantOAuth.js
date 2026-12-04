import { createClient } from '@supabase/supabase-js';

// Satu server MCP untuk beberapa aplikasi chat. Callback harus persis; klien publik + PKCE S256.
export const CLIENTS = {
  'prasara-chatgpt': { key: 'chatgpt', name: 'ChatGPT', redirect: 'https://chatgpt.com/connector_platform_oauth_redirect' },
  'prasara-claude': { key: 'claude', name: 'Claude', redirect: 'https://claude.ai/api/mcp/auth_callback' },
};
export const SCOPES = ['reports:read', 'drafts:write'];
export const SCOPE = SCOPES.join(' ');
const proof = /^[A-Za-z0-9_-]{43}$/;
export const businessId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const reportDate = /^\d{4}-\d{2}-\d{2}$/;

export function issuer() {
  return new URL(process.env.ASSISTANT_ISSUER || 'https://prasara-id.vercel.app').origin;
}

export function resource() {
  return issuer() + '/api/assistant/mcp';
}

export function bearer(request) {
  return /^Bearer ([\w.-]+)$/i.exec(request.headers.get('authorization') || '')?.[1];
}

export function database(token) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(token && { global: { headers: { Authorization: `Bearer ${token}` } } }),
  });
}

export function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export async function boundedBody(request, type) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== type || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return type === 'application/json' ? JSON.parse(body) : new URLSearchParams(body);
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export function clientByRedirect(uris) {
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 3 || uris.some((u) => typeof u !== 'string')) return null;
  const id = Object.keys(CLIENTS).find((key) => uris.includes(CLIENTS[key].redirect));
  // Semua callback yang didaftarkan harus milik satu klien yang dikenal.
  return id && uris.every((u) => u === CLIENTS[id].redirect) ? id : null;
}

export function clientMetadata(id) {
  return {
    client_id: id, client_name: CLIENTS[id].name, client_id_issued_at: 1764547200,
    redirect_uris: [CLIENTS[id].redirect], grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE,
  };
}

function scopeOk(params) {
  if (!params.has('scope')) return true;
  const asked = (params.get('scope') || '').split(' ').filter(Boolean);
  return asked.every((item) => SCOPES.includes(item));
}

function resourceOk(params) {
  // Spesifikasi MCP mewajibkan klien mengirim resource; bila ada harus menunjuk server ini.
  return !params.has('resource') || params.get('resource') === resource();
}

export function authorizeParams(params) {
  const state = params.get('state') || '';
  const challenge = params.get('code_challenge') || '';
  const client = CLIENTS[params.get('client_id')];
  if (!client || params.get('redirect_uri') !== client.redirect
      || params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256'
      || !proof.test(challenge) || state.length < 1 || state.length > 1024
      || !resourceOk(params) || !scopeOk(params)) return null;
  return { state, challenge, client };
}

export function callback(client, state, params) {
  const url = new URL(client.redirect);
  url.search = new URLSearchParams({ ...params, state, iss: issuer() });
  return url.toString();
}

export function tokenParams(params) {
  const client = params && CLIENTS[params.get('client_id')];
  if (!client || !resourceOk(params)) return null;
  if (params.get('grant_type') === 'authorization_code') {
    if (params.get('redirect_uri') !== client.redirect) return null;
    return { rpc: 'assistant_oauth_exchange', args: { p_code: params.get('code'), p_verifier: params.get('code_verifier'), p_client: client.key } };
  }
  if (params.get('grant_type') === 'refresh_token') {
    return { rpc: 'assistant_oauth_refresh', args: { p_refresh: params.get('refresh_token'), p_client: client.key } };
  }
  return null;
}
