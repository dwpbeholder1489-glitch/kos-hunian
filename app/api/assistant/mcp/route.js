import { bearer, boundedBody, database, issuer, json, SCOPE, SCOPES } from '@/lib/assistantOAuth';
import { incomeStatement } from '@/lib/finRatios';

// Satu server MCP untuk ChatGPT dan Claude. Semua aturan & izin ada di database (assistant_mcp_call);
// rute ini hanya menerjemahkan JSON-RPC MCP. Asisten tidak pernah menulis transaksi: pratinjau = draf
// yang disimpan pemilik sendiri dari PRASARA.
const date = { type: 'string', format: 'date', description: 'Tanggal YYYY-MM-DD (WIB)' };
const period = {
  type: 'object', properties: { from: date, to: date }, required: ['from', 'to'], additionalProperties: false,
};
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TOOLS = [
  {
    name: 'prasara_info_bisnis', tool: 'info_bisnis', title: 'Info bisnis PRASARA',
    description: 'Nama bisnis, tanggal hari ini (WIB), akun pembayaran, jenis transaksi, dan daftar kategori biaya beserta id. Panggil dulu sebelum menyiapkan pratinjau agar tidak menebak kategori.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: READ,
  },
  {
    name: 'prasara_laporan_keuangan', tool: 'laporan_keuangan', title: 'Baca laba rugi dan neraca PRASARA',
    description: 'Laba rugi dan neraca untuk bisnis yang disetujui pemilik. Angka sama dengan layar Pembukuan. Periode maksimal 400 hari, tanggal akhir paling lambat hari ini.',
    inputSchema: period, annotations: READ,
  },
  {
    name: 'prasara_arus_kas', tool: 'arus_kas', title: 'Baca arus kas PRASARA',
    description: 'Arus kas (saldo awal, masuk, keluar, akhir) untuk bisnis yang disetujui pemilik. Periode maksimal 400 hari.',
    inputSchema: period, annotations: READ,
  },
  {
    name: 'prasara_cari_transaksi', tool: 'cari_transaksi', title: 'Cari catatan biaya & kas',
    description: 'Daftar catatan Pengeluaran dan Kas (prive, pendapatan lain, setoran modal, dll.) dalam periode maksimal 92 hari, paling banyak 60 terbaru. Pakai untuk memeriksa apakah transaksi sudah pernah dicatat sebelum membuat pratinjau.',
    inputSchema: period, annotations: READ,
  },
  {
    name: 'prasara_pratinjau_transaksi', tool: 'pratinjau_transaksi', title: 'Siapkan draf transaksi (belum tersimpan)', drafts: true,
    description: 'Menyiapkan DRAF biaya, prive, atau pendapatan lain beserta dampak jurnal dan peringatan dobel. TIDAK mencatat apa pun: pemilik harus membuka tautan draf dan menekan Simpan di PRASARA. Jangan mengarang data: tanyakan jumlah, tanggal, akun (kas/bank) dan kategori bila belum jelas. Kirim ulang dengan isi sama = draf yang sama. Untuk dua transaksi kembar yang memang berbeda, isi kunci yang berbeda.',
    inputSchema: {
      type: 'object',
      properties: {
        jenis: { type: 'string', enum: ['biaya', 'prive', 'pendapatan_lain'] },
        jumlah: { type: 'integer', minimum: 1, description: 'Rupiah bulat' },
        tanggal: date,
        akun: { type: 'string', enum: ['kas', 'bank'], description: 'Dibayar dari / masuk ke' },
        kategori_id: { type: 'string', description: 'Wajib untuk biaya: id dari prasara_info_bisnis' },
        keterangan: { type: 'string', maxLength: 200 },
        kunci: { type: 'string', maxLength: 80, description: 'Opsional: kunci unik agar tidak tercatat dua kali' },
      },
      required: ['jenis', 'jumlah', 'tanggal', 'akun'], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];
const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const ORIGINS = new Set(['https://chatgpt.com', 'https://claude.ai', 'https://claude.com']);
const INSTRUCTIONS = 'Asisten Bisnis PRASARA. Mata uang IDR, zona waktu Asia/Jakarta. Gunakan tanggal yang disebutkan atau disetujui pengguna. '
  + 'Jangan mengarang harga, kategori, akun, atau jumlah; tanyakan bila belum jelas. Pratinjau hanya menyiapkan draf: '
  + 'selalu berikan tautan draf dan jelaskan bahwa transaksi baru tercatat setelah pemilik menekan Simpan di PRASARA.';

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
        capabilities: { tools: {} }, serverInfo: { name: 'PRASARA', version: '1.1.0' }, instructions: INSTRUCTIONS,
      });
    case 'ping':
      return result({});
    case 'tools/list':
      return result({
        tools: TOOLS.filter((entry) => !entry.drafts || data.drafts_allowed).map((entry) => ({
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
