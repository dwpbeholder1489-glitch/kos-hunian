// Alat MCP Asisten Bisnis tahap 2: node --test tests/business-assistant-tools.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOOLS, INSTRUCTIONS, visibleTools } from '../lib/assistantTools.js';
import { SIMPLE_KINDS, draftKind, draftSourcePath } from '../lib/assistant.js';

const sql = readFileSync(new URL('../supabase/migrations/20261204200000_business_assistant_tahap2.sql', import.meta.url), 'utf8');
const caps = (sql.match(/create function prasara_private\.assistant_caps[\s\S]*?end \$\$;/) || [''])[0];

test('nama & kode alat unik, setiap kode dikenal database', () => {
  assert.equal(new Set(TOOLS.map((t) => t.name)).size, TOOLS.length);
  assert.equal(new Set(TOOLS.map((t) => t.tool)).size, TOOLS.length);
  for (const t of TOOLS) {
    assert.match(t.name, /^prasara_[a-z_]+$/);
    assert.ok(caps.includes(`'${t.tool}'`), `kode ${t.tool} ada di assistant_caps`);
  }
});

test('skema: required ada di properties, tanpa properti liar', () => {
  for (const t of TOOLS) {
    const s = t.inputSchema;
    assert.equal(s.type, 'object');
    assert.equal(s.additionalProperties, false, t.name);
    for (const key of s.required || []) assert.ok(s.properties[key], `${t.name}.${key}`);
  }
});

test('draf tidak pernah destruktif dan selalu menyebut tombol Simpan', () => {
  for (const t of TOOLS.filter((x) => x.drafts)) {
    assert.equal(t.annotations.destructiveHint, false);
    assert.match(t.description, /Simpan/);
    assert.match(t.description, /[Jj]angan mengarang/);
  }
  assert.match(INSTRUCTIONS, /cari_produk/);
});

test('alat mengikuti mode & kemampuan bisnis', () => {
  const names = (data) => visibleTools(data).map((t) => t.tool);
  const toko = ['info_bisnis', 'laporan_keuangan', 'cari_produk', 'draf_pembelian', 'pratinjau_transaksi'];
  assert.deepEqual(names({ drafts_allowed: false, tools: toko }).sort(), ['cari_produk', 'info_bisnis', 'laporan_keuangan']);
  assert.ok(names({ drafts_allowed: true, tools: toko }).includes('draf_pembelian'));
  assert.ok(!names({ drafts_allowed: true, tools: toko }).includes('draf_penjualan'), 'Kasir tidak tampil bila bukan kemampuan bisnis');
  assert.ok(names({ drafts_allowed: true }).length === TOOLS.length, 'tanpa daftar = perilaku lama (semua)');
});

test('label & tautan draf', () => {
  for (const kind of SIMPLE_KINDS) assert.notEqual(draftKind(kind), kind);
  assert.equal(draftSourcePath({ ref_table: 'sales', ref_label: 'TRX-261204-001' }), '/penjualan?nota=TRX-261204-001');
  assert.equal(draftSourcePath({ ref_table: 'products', ref_label: 'Beras & Gula' }), '/barang?cari=Beras%20%26%20Gula');
  assert.equal(draftSourcePath({ ref_table: 'purchases' }), '/belanja');
});
