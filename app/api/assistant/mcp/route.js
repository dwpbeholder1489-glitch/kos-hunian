import { bearer, boundedBody, database, issuer, json, reportDate, SCOPE } from '@/lib/assistantOAuth';
import { incomeStatement } from '@/lib/finRatios';

const tools = [
  ['prasara_laporan_keuangan', 'Baca laba rugi dan neraca PRASARA', 'financials'],
  ['prasara_arus_kas', 'Baca arus kas PRASARA', 'cashflow'],
];
const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const securitySchemes = [{ type: 'oauth2', scopes: [SCOPE] }];

function unauthorized() {
  return json({ error: 'invalid_token' }, 401, {
    'WWW-Authenticate': `Bearer resource_metadata="${issuer()}/.well-known/oauth-protected-resource", scope="${SCOPE}"`,
  });
}

export async function POST(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== 'https://chatgpt.com' && origin !== issuer()) return json({ error: 'invalid_origin' }, 403);

  const token = bearer(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return unauthorized();
  const message = await boundedBody(request, 'application/json');
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string'
      || (Object.hasOwn(message, 'id') && !['number', 'string'].includes(typeof message.id))) {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400);
  }

  const result = (value) => json({ jsonrpc: '2.0', id: message.id, result: value });
  const failure = (code, messageText) => json({ jsonrpc: '2.0', id: message.id, error: { code, message: messageText } });
  const isCall = message.method === 'tools/call' && Object.hasOwn(message, 'id');
  const tool = isCall && tools.find(([name]) => name === message.params?.name);
  const args = message.params?.arguments;
  const validDates = typeof args?.from === 'string' && typeof args?.to === 'string'
    && reportDate.test(args.from) && reportDate.test(args.to) && Object.keys(args).length === 2;
  const report = tool && validDates ? tool[2] : null;
  const { data, error } = await database().rpc('assistant_chatgpt_call', {
    p_token: token, p_report: report, p_from: report ? args.from : null, p_to: report ? args.to : null,
  });
  if (error?.code === '22007' || error?.code === '22008') return failure(-32602, 'Tanggal tidak valid');
  if (error) return failure(-32603, 'PRASARA belum dapat mengambil laporan');
  if (!data) return unauthorized();
  if (!Object.hasOwn(message, 'id')) return new Response(null, { status: 202 });

  switch (message.method) {
    case 'initialize':
      return result({
        protocolVersion: versions.includes(message.params?.protocolVersion) ? message.params.protocolVersion : versions[0],
        capabilities: { tools: {} }, serverInfo: { name: 'PRASARA', version: '1.0.0' },
        instructions: 'Gunakan tanggal yang disebutkan atau disetujui pengguna. Laporkan nama bisnis dan periode dari hasil. Mata uang IDR.',
      });
    case 'ping':
      return result({});
    case 'tools/list':
      return result({
        tools: tools.map(([name, title]) => ({
          name, title,
          description: title + ' untuk bisnis yang disetujui pemilik saat menghubungkan akun. Gunakan tanggal awal dan akhir eksplisit.',
          inputSchema: {
            type: 'object', properties: { from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' } },
            required: ['from', 'to'], additionalProperties: false,
          },
          securitySchemes, _meta: { securitySchemes },
          annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        })),
      });
    case 'tools/call':
      if (!report) return failure(-32602, 'Pilih laporan dan tanggal dalam format YYYY-MM-DD');
      if (data.ok && report === 'financials') data.income_statement = incomeStatement(data.data.laba_rugi.cur);
      return result({ isError: !data.ok, content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
    default:
      return failure(-32601, 'Method not found');
  }
}

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
