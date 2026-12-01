import { createClient } from '@supabase/supabase-js';
import { incomeStatement } from '@/lib/finRatios';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const date = /^\d{4}-\d{2}-\d{2}$/;
const outcomes = { invalid_period: 400, rate_limited: 429, report_failed: 500 };
const databaseErrors = {
  PGRST301: [401, 'invalid_session'],
  PGRST303: [401, 'invalid_session'],
  '42501': [403, 'access_denied'],
  '22007': [400, 'invalid_period'],
  '22008': [400, 'invalid_period'],
};

function reply(body, status = 200) {
  const headers = { 'Cache-Control': 'no-store' };
  if (status === 429) headers['Retry-After'] = '60';
  return Response.json(body, { status, headers });
}

export async function POST(request) {
  const token = /^Bearer ([\w.-]+)$/i.exec(request.headers.get('authorization') || '')?.[1];
  if (!token) return reply({ ok: false, code: 'session_required' }, 401);

  const params = new URL(request.url).searchParams;
  const businessId = params.get('business_id') || '';
  const report = params.get('report');
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  if (!uuid.test(businessId) || !['financials', 'cashflow'].includes(report) || !date.test(from) || !date.test(to)) {
    return reply({ ok: false, code: 'invalid_request' }, 400);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return reply({ ok: false, code: 'unavailable' }, 503);

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.rpc('assistant_read_report', {
    p_kos: businessId, p_report: report, p_from: from, p_to: to,
  });
  if (error) {
    const [status, code] = databaseErrors[error.code] || [500, 'report_failed'];
    return reply({ ok: false, code }, status);
  }
  if (!data?.ok) {
    const code = data?.code || 'report_failed';
    return reply({ ok: false, code }, outcomes[code] || 500);
  }
  if (report === 'financials') data.income_statement = incomeStatement(data.data.laba_rugi.cur);
  return reply(data);
}
