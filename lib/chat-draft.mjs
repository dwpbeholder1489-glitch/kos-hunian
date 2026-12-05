// The draft retains only catalogue choices and request IDs. Prices are resolved by the server.
export function addChatDraftLine(lines, line, limit = 50) {
  const exists = lines.find((row) => row.id === line.id && row.unit === line.unit);
  if (exists) return lines.map((row) => row === exists ? { ...row, qty: String((Number(String(row.qty).replace(',', '.')) || 0) + 1) } : row);
  return lines.length < limit ? [...lines, { ...line, qty: '1' }] : lines;
}

export function readChatDrafts(storage, key) {
  try {
    const saved = JSON.parse(storage.getItem(key) || '{}');
    return Object.fromEntries(['order', 'quote'].flatMap((mode) => {
      const draft = saved?.[mode];
      return draft && typeof draft.id === 'string' && typeof draft.message === 'string' && Array.isArray(draft.lines)
        ? [[mode, { ...draft, lines: draft.lines.filter((line) => typeof line?.id === 'string' && typeof line.unit === 'string').slice(0, 50) }]]
        : [];
    }));
  } catch { return {}; }
}
