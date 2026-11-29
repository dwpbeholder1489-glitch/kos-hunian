const fmtDate = (value) => String(value).replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, '$3/$2/$1');
const number = (value) => Number(value).toLocaleString('id-ID', { maximumFractionDigits: 3 });
const numeric = (type) => type === 'r' || type === 'n';

export async function makePdf(data) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const title = data.title || `Data bisnis · ${data.business}`;
  doc.setTitle(title);
  doc.setCreator('PRASARA');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const clean = (value) => Array.from(String(value ?? '').replace(/\r\n?/g, '\n').replace(/−/g, '-').replace(/[^\S\n]+/g, ' '), (char) => {
    if (char === '\n') return char;
    try { font.encodeText(char); return char; } catch { return '?'; }
  }).join('');
  const display = (value, type) => {
    if (value == null || value === '') return '';
    if (numeric(type) && Number.isFinite(Number(value))) return (type === 'r' ? 'Rp ' : '') + number(value);
    return type === 'd' ? fmtDate(value) : value;
  };
  const [width, height] = data.document || data.portrait ? [595.28, 841.89] : [841.89, 595.28];
  const margin = 36, usable = width - margin * 2, bottom = 48;
  const navy = rgb(.07, .14, .24), teal = rgb(.04, .35, .36), grey = rgb(.32, .38, .45);
  const white = rgb(1, 1, 1), pale = rgb(.94, .96, .97), line = rgb(.80, .85, .88);
  let page, y;
  const wrap = (value, max, size, face = font) => clean(value).split('\n').flatMap((paragraph) => {
    const lines = [];
    let row = '';
    for (const word of paragraph.split(' ')) {
      const next = row ? row + ' ' + word : word;
      if (face.widthOfTextAtSize(next, size) <= max) { row = next; continue; }
      if (row) lines.push(row);
      row = '';
      for (const char of word) {
        if (row && face.widthOfTextAtSize(row + char, size) > max) { lines.push(row); row = ''; }
        row += char;
      }
    }
    return [...lines, row];
  });
  const draw = (value, x, top, size, face = font, color = navy) => {
    page.drawText(value, { x, y: top - size, size, font: face, color });
  };
  const rule = (top) => page.drawLine({ start: { x: margin, y: top }, end: { x: width - margin, y: top }, thickness: .5, color: line });
  const newPage = () => {
    page = doc.addPage([width, height]);
    page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: teal });
    y = height - margin;
    for (const part of wrap(data.business, usable, 10, bold).slice(0, 2)) {
      draw(part, margin, y, 10, bold, teal);
      y -= 13;
    }
    for (const part of wrap(title, usable, 23, bold).slice(0, 3)) {
      draw(part, margin, y, 23, bold);
      y -= 28;
    }
    for (const part of wrap(data.subtitle || data.address, usable, 10).slice(0, 3)) {
      draw(part, margin, y, 10, font, grey);
      y -= 13;
    }
    y -= 8;
    rule(y);
    y -= 14;
  };
  const block = (value, size = 10, face = font, color = navy) => {
    for (const part of wrap(value, usable, size, face)) {
      if (y < bottom + size + 4) newPage();
      draw(part, margin, y, size, face, color);
      y -= size + 4;
    }
  };

  newPage();
  if (data.document) {
    for (const value of data.issuer || []) block(value, 9, font, grey);
    if (data.issuer?.length) y -= 10;
  }
  if (data.status) { block(data.status, 12, bold); y -= 8; }

  for (const sheet of data.sheets) {
    const heading = (continued = false) => {
      const label = continued ? `${sheet.name || sheet.caption || title} · lanjutan` : sheet.name;
      if (label) { block(label, 12, bold, teal); y -= 5; }
      if (!continued && sheet.caption) block(sheet.caption, 10, bold);
    };
    if (y < bottom + 88) newPage();
    heading();
    if (sheet.text != null) {
      block(sheet.text, sheet.muted ? 9 : 10, font, sheet.muted ? grey : navy);
      y -= 10;
      continue;
    }
    if (!sheet.rows.length) { block('Belum ada data.', 9, font, grey); y -= 14; continue; }

    const size = data.document ? 9 : 8.5;
    const step = size + 4;
    const cells = sheet.rows.map((row) => sheet.cols.map((_, j) => display(row[j], sheet.types[j])));
    const weights = sheet.cols.map((col, j) => {
      const samples = [col, ...cells.slice(0, 400).map((row) => row[j])];
      return Math.min(230, Math.max(28, ...samples.map((value) => font.widthOfTextAtSize(clean(value).replace(/\n/g, ' '), size) + 14)));
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((weight) => usable * weight / sum);
    const prepare = (row, face) => row.map((value, j) => wrap(value, widths[j] - 10, size, face));
    const headers = prepare(sheet.cols, bold);
    const headHeight = Math.max(...headers.map((cell) => cell.length)) * step + 8;
    const paint = (columns, start, count, face, foreground, background) => {
      const depth = count * step + 8;
      page.drawRectangle({ x: margin, y: y - depth, width: usable, height: depth, color: background });
      let x = margin;
      columns.forEach((col, j) => {
        col.slice(start, start + count).forEach((part, index) => {
          const left = (numeric(sheet.types[j]) || sheet.alignRight?.includes(j)) ? x + widths[j] - 5 - face.widthOfTextAtSize(part, size) : x + 5;
          draw(part, left, y - 4 - index * step, size, face, foreground);
        });
        x += widths[j];
      });
      y -= depth;
    };
    if (headHeight > height - 285) throw new Error('Judul kolom terlalu panjang untuk PDF.');
    const head = () => paint(headers, 0, (headHeight - 8) / step, bold, white, navy);
    const next = () => { newPage(); heading(true); head(); };
    if (y - headHeight < bottom + step + 8) { newPage(); heading(); }
    head();
    cells.forEach((row, index) => {
      const strong = sheet.totalRows?.includes(index);
      const face = strong ? bold : font;
      const columns = prepare(row, face);
      const depth = Math.max(...columns.map((cell) => cell.length));
      if (y - depth * step - 8 < bottom && depth * step + 8 <= height - 210 - headHeight) next();
      for (let start = 0; start < depth;) {
        if (y < bottom + step + 8) next();
        const count = Math.min(depth - start, Math.floor((y - bottom - 8) / step));
        paint(columns, start, count, face, navy, strong || index % 2 === 0 ? pale : white);
        start += count;
      }
    });
    y -= 19;
  }

  for (const note of data.notes || (data.note ? [data.note] : [])) {
    if (!note) continue;
    block(note, 9, font, grey);
    y -= 5;
  }
  if (data.signatures?.length) {
    if (y < bottom + 94) newPage();
    y -= 12;
    const column = usable / data.signatures.length;
    data.signatures.forEach(([label, name], index) => {
      const x = margin + index * column;
      draw(clean(label), x, y, 9, bold);
      page.drawLine({ start: { x, y: y - 54 }, end: { x: x + column - 20, y: y - 54 }, thickness: .5, color: grey });
      wrap(name, column - 20, 9).slice(0, 2).forEach((part, i) => draw(part, x, y - 59 - i * 11, 9));
    });
  }

  const pages = doc.getPages();
  pages.forEach((item, index) => {
    page = item;
    rule(36);
    draw(data.exported_at ? clean(`PRASARA · ${data.exported_at} WIB`) : 'PRASARA', margin, 28, 8, font, grey);
    const label = `${index + 1} / ${pages.length}`;
    draw(label, width - margin - font.widthOfTextAtSize(label, 8), 28, 8, font, grey);
  });
  return new Blob([await doc.save()], { type: 'application/pdf' });
}
