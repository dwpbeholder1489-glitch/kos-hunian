import { issuer, json, resource, SCOPES } from '@/lib/assistantOAuth';

export function GET() {
  return json({ resource: resource(), authorization_servers: [issuer()], scopes_supported: SCOPES, bearer_methods_supported: ['header'] });
}
