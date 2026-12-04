import { bearer, boundedBody, database, issuer, json, SCOPE, SCOPES } from '@/lib/assistantOAuth';
import { incomeStatement } from '@/lib/finRatios';
import { INSTRUCTIONS, TOOLS, visibleTools } from '@/lib/assistantTools';

// Satu server MCP untuk ChatGPT dan Claude. Semua aturan & izin ada di database (assistant_mcp_call);
// rute ini hanya menerjemahkan JSON-RPC MCP. Asisten tidak pernah menulis transaksi: pratinjau = draf
// yang disimpan pemilik sendiri dari PRASARA. Definisi alat di lib/assistantTools.js.
const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const ORIGINS = new Set(['https://chatgpt.com', 'https://claude.ai', 'https://claude.com']);
function unauthorized() {
  return json({ error: 'invalid_token' }, 401, {
    'WWW-Authenticate': `Bearer resource_metadata="${issuer()}/.well-known/oauth-protected-resource", scope="${SCOPE}"`,
  });
}

function scopesFor(def) {
  return [{ type: 'oauth2', scopes: [def.drafts ? SCOPES[1] : SCOPES[0]] }];
}

export async function POST(request) {
  const origin = request.headers.get('origin');
  if (origin && !ORIGINS.has(origin) && origin !== issuer()) return json({ error: 'invalid_origin' }, 403);

  const token = bearer(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return unauthorized();
  const message = await boundedBody(request, 'application/json');
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string'
      || (Object.hasOwn(message, 'id') && !['number', 'string'].includes(typeof message.id))) {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400);
  }

  const result = (value) => json({ jsonrpc: '2.0', id: message.id, result: value });
  const failure = (code, text) => json({ jsonrpc: '2.0', id: message.id, error: { code, message: text } });
  const isCall = message.method === 'tools/call' && Object.hasOwn(message, 'id');
  const def = isCall ? TOOLS.find((entry) => entry.name === message.params?.name) : null;
  const args = message.params?.arguments ?? {};
  if (isCall && (!def || typeof args !== 'object' || Array.isArray(args))) return failure(-32602, 'Alat atau argumen tidak dikenal');

  const { data, error } = await database().rpc('assistant_mcp_call', {
    p_token: token, p_tool: def ? def.tool : null, p_args: def ? args : null,
  });
  if (error?.code === '22007' || error?.code === '22008') return failure(-32602, 'Tanggal tidak valid (YYYY-MM-DD)');
  if (error?.code === '22023') return failure(-32602, 'Argumen tidak valid');
  if (error) return failure(-32603, 'PRASARA belum dapat memproses permintaan');
  if (!data) return unauthorized();
  if (!Object.hasOwn(message, 'id')) return new Response(null, { status: 202 });

  switch (message.method) {
    case 'initialize':
      return result({
        protocolVersion: versions.includes(message.params?.protocolVersion) ? message.params.protocolVersion : versions[0],
        capabilities: { tools: {} }, serverInfo: { name: 'PRASARA', version: '1.2.0' }, instructions: INSTRUCTIONS,
      });
    case 'ping':
      return result({});
    case 'tools/list':
      return result({
        tools: visibleTools(data).map((entry) => ({
          name: entry.name, title: entry.title, description: entry.description, inputSchema: entry.inputSchema,
          securitySchemes: scopesFor(entry), _meta: { securitySchemes: scopesFor(entry) }, annotations: entry.annotations,
        })),
      });
    case 'tools/call': {
      if (data.ok && def.tool === 'laporan_keuangan') data.income_statement = incomeStatement(data.data.laba_rugi.cur);
      if (data.ok && data.draf?.path) data.draf.link = issuer() + data.draf.path;
      return result({ isError: !data.ok, content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
    }
    default:
      return failure(-32601, 'Method not found');
  }
}

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
