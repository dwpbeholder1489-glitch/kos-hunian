export async function reportRows(query, signal) {
  const rows = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    signal?.throwIfAborted();
    const page = query().range(offset, offset + size - 1);
    const { data, error } = await (signal ? page.abortSignal(signal) : page);
    if (error) throw error;
    rows.push(...data);
    if (data.length < size) return rows;
  }
}
