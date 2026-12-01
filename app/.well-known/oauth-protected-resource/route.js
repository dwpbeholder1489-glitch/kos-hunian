import { issuer, json, resource, SCOPE } from '@/lib/assistantOAuth';

export function GET() {
  return json({ resource: resource(), authorization_servers: [issuer()], scopes_supported: [SCOPE], bearer_methods_supported: ['header'] });
}
