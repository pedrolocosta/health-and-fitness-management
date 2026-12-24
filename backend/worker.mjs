const STRAVA = 'https://www.strava.com';
const SCOPES = 'read,activity:read';
const noCache = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'" };
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...noCache, 'Content-Type': 'application/json; charset=utf-8', ...extra } });
const redirect = (location, cookie) => new Response(null, { status: 303, headers: { ...noCache, Location: location, ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
const cookie = (value, age) => `__Host-strava_state=${value}; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age=${age}`;
const unix = () => Math.floor(Date.now() / 1000);
const decode = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const decodeJSON = s => JSON.parse(new TextDecoder().decode(decode(s)));
const equals = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i); return diff === 0; };
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join('');

// Check both the signed Access token and the exact owner identity; never trust an email header alone.
export async function authenticate(request, env) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.OWNER_EMAIL || !/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(env.ACCESS_TEAM_DOMAIN)) throw new ApiError(503, 'Private access not configured.');
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) throw new ApiError(401, 'Private access required.');
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  let header, claims, parts;
  try {
    parts = jwt.split('.'); if (parts.length !== 3) throw Error();
    header = decodeJSON(parts[0]); claims = decodeJSON(parts[1]);
    if (header.alg !== 'RS256' || !header.kid || claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(env.ACCESS_AUD) || !Number.isFinite(claims.exp) || claims.exp <= unix() || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > unix())) || typeof claims.email !== 'string' || claims.email.toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) throw Error();
  } catch { throw new ApiError(403, 'Access denied.'); }
  const keys = await fetch(`${issuer}/cdn-cgi/access/certs`, { cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(8000) });
  if (!keys.ok) throw new ApiError(503, 'Access verification unavailable.');
  const jwk = (await keys.json()).keys?.find(k => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) throw new ApiError(403, 'Access denied.');
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))) throw Error();
  } catch { throw new ApiError(403, 'Access denied.'); }
}

function config(request, env) {
  if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET || !env.STRAVA_REDIRECT_URI || !env.AUTH_DB) throw new ApiError(503, 'Integration not configured.');
  const url = new URL(env.STRAVA_REDIRECT_URI);
  if (url.protocol !== 'https:' || url.pathname !== '/oauth/callback' || url.search || url.hash || new URL(request.url).origin !== url.origin) throw new ApiError(503, 'Integration origin mismatch.');
}
async function tokenRequest(env, params) {
  let res;
  try { res = await fetch(`${STRAVA}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...params }), signal: AbortSignal.timeout(15000) }); }
  catch { throw new ApiError(502, 'Strava token service unavailable.'); }
  if (!res.ok) throw new ApiError(502, 'Strava authorization failed. Reconnect if the problem persists.');
  const data = await res.json();
  if (typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string' || !Number.isFinite(data.expires_at)) throw new ApiError(502, 'Unexpected Strava token response.');
  return data;
}
async function getToken(env) {
  const row = await env.AUTH_DB.prepare('SELECT * FROM strava_auth WHERE id=1').first();
  if (!row) throw new ApiError(409, 'Connect Strava first.');
  if (row.expires_at > unix() + 90) return row.access_token;
  // Conditional lease prevents concurrent requests from racing refresh-token rotation.
  const lock = random();
  const acquired = await env.AUTH_DB.prepare('UPDATE strava_auth SET refresh_lock=?, refresh_lock_until=? WHERE id=1 AND expires_at<=? AND refresh_lock_until<=?').bind(lock, unix()+60, unix()+90, unix()).run();
  if (acquired.meta.changes !== 1) throw new ApiError(503, 'Token refresh in progress. Please retry.');
  try {
    // Re-read after acquiring the lease rather than use a possibly stale token.
    const current = await env.AUTH_DB.prepare('SELECT refresh_token FROM strava_auth WHERE id=1 AND refresh_lock=?').bind(lock).first();
    if (!current) throw new ApiError(503, 'Connection changed. Please retry.');
    const t = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: current.refresh_token });
    const saved = await env.AUTH_DB.prepare('UPDATE strava_auth SET access_token=?, refresh_token=?, expires_at=?, refresh_lock=NULL, refresh_lock_until=0 WHERE id=1 AND refresh_lock=?').bind(t.access_token, t.refresh_token, t.expires_at, lock).run();
    if (saved.meta.changes !== 1) throw new ApiError(503, 'Connection changed. Please retry.');
    return t.access_token;
  } finally { await env.AUTH_DB.prepare('UPDATE strava_auth SET refresh_lock=NULL, refresh_lock_until=0 WHERE id=1 AND refresh_lock=?').bind(lock).run(); }
}
const runTypes = new Set(['Run', 'TrailRun', 'VirtualRun']);
const runType = activity => activity?.sport_type ?? activity?.type;
const fields = ['id', 'start_date', 'distance', 'moving_time'];
export function selectFields(activity) {
  const result = Object.fromEntries(fields.filter(key => Object.hasOwn(activity, key)).map(key => [key, activity[key]]));
  if (runType(activity) !== undefined) result.sport_type = runType(activity);
  return result;
}
function bounded(value, fallback, max) {
  if (value === null) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) throw new ApiError(400, 'Invalid pagination parameter.');
  return Number(value);
}
async function activities(url, env) {
  const page = bounded(url.searchParams.get('page'), 1, 1000);
  const perPage = bounded(url.searchParams.get('per_page'), 100, 200);
  const token = await getToken(env);
  const out = await fetch(`${STRAVA}/api/v3/athlete/activities?${new URLSearchParams({ page: String(page), per_page: String(perPage) })}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  if (out.status === 429) throw new ApiError(429, 'Strava rate limit reached. Retry later.');
  if (out.status === 401) throw new ApiError(409, 'Strava authorization expired or revoked. Reconnect.');
  if (!out.ok) throw new ApiError(502, 'Strava activities unavailable.');
  const data = await out.json();
  if (!Array.isArray(data)) throw new ApiError(502, 'Unexpected activity response.');
  const runs = data.filter(activity => runTypes.has(runType(activity))).map(selectFields);
  // Strava can return short upstream pages. A page without runs may still have a next page.
  const nextPage = data.length && page < 1000 ? page + 1 : null;
  return json({ source: 'strava', extracted_at: new Date().toISOString(), page, per_page: perPage, count: runs.length, upstream_count: data.length, next_page: nextPage, activities: runs }, 200, url.searchParams.get('download') === '1' ? {'Content-Disposition': `attachment; filename="strava-runs-${page}.json"`} : {});
}

export default { async fetch(request, env) {
  try {
    const url = new URL(request.url);
    // Authenticate ALL routes, including dashboard, OAuth callback, exports and unknown paths.
    await authenticate(request, env);
    config(request, env);
    if (request.method !== 'GET') return json({error:'Method not allowed.'}, 405, {Allow:'GET'});
    if (url.pathname === '/') {
      const connected = !!await env.AUTH_DB.prepare('SELECT id FROM strava_auth WHERE id=1').first();
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Health &amp; Fitness — private integration</title><h1>Running data</h1><p>Strava: ${connected ? 'Connected (authorization stored)' : 'Not connected'}</p><p><a href="/oauth/start">${connected ? 'Reconnect' : 'Connect Strava'}</a></p>${connected ? '<p><a href="/api/activities?download=1">Export runs (first activity page)</a></p>' : ''}<p>Private, read-only access. No activity modifications.</p></html>`, {headers:{...noCache,'Content-Type':'text/html; charset=utf-8'}});
    }
    if (url.pathname === '/oauth/start') {
      const state = random();
      const params = new URLSearchParams({client_id:env.STRAVA_CLIENT_ID,redirect_uri:env.STRAVA_REDIRECT_URI,response_type:'code',approval_prompt:'force',scope:SCOPES,state});
      return redirect(`${STRAVA}/oauth/authorize?${params}`, cookie(state, 600));
    }
    if (url.pathname === '/oauth/callback') {
      const state = url.searchParams.get('state');
      const saved = request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-strava_state='))?.slice('__Host-strava_state='.length);
      if (!state || !saved || !equals(state, saved)) throw new ApiError(400, 'Invalid or expired authorization state. Start again.');
      const code = url.searchParams.get('code');
      const scopes = (url.searchParams.get('scope') || '').split(/[ ,]+/);
      if (!code || !scopes.includes('activity:read') || !scopes.includes('read')) return json({error:'Required read-only permissions were not granted. Start again.'}, 400, {'Set-Cookie':cookie('',0)});
      const t = await tokenRequest(env, { grant_type:'authorization_code', code });
      if (!Number.isSafeInteger(t.athlete?.id)) throw new ApiError(502, 'Unexpected athlete identity.');
      if (env.STRAVA_ATHLETE_ID && String(t.athlete.id) !== env.STRAVA_ATHLETE_ID) throw new ApiError(403, 'Unexpected athlete account.');
      await env.AUTH_DB.prepare('INSERT INTO strava_auth (id,athlete_id,access_token,refresh_token,expires_at) VALUES (1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET athlete_id=excluded.athlete_id,access_token=excluded.access_token,refresh_token=excluded.refresh_token,expires_at=excluded.expires_at,refresh_lock=NULL,refresh_lock_until=0').bind(t.athlete.id,t.access_token,t.refresh_token,t.expires_at).run();
      return redirect('/', cookie('',0));
    }
    if (url.pathname === '/api/activities') return await activities(url, env);
    return json({error:'Not found.'},404);
  } catch (error) { return json({error: error instanceof ApiError ? error.message : 'Integration temporarily unavailable.'}, error instanceof ApiError ? error.status : 503); }
} };
