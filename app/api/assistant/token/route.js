import { boundedBody, database, json, tokenParams } from '@/lib/assistantOAuth';

export async function POST(request) {
  const params = tokenParams(await boundedBody(request, 'application/x-www-form-urlencoded'));
  if (!params) return json({ error: 'invalid_request' }, 400);
  const { data, error } = await database().rpc('assistant_chatgpt_exchange', params);
  if (error) return json({ error: 'server_error' }, 500);
  return data ? json(data) : json({ error: 'invalid_grant' }, 400);
}
