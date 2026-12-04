import { issuer, json, SCOPES } from '@/lib/assistantOAuth';

export function GET() {
  const origin = issuer();
  return json({
    issuer: origin,
    authorization_response_iss_parameter_supported: true,
    authorization_endpoint: origin + '/api/assistant/authorize',
    token_endpoint: origin + '/api/assistant/token',
    registration_endpoint: origin + '/api/assistant/register',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: SCOPES,
  });
}
