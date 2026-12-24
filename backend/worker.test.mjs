import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import worker, { selectFields } from './worker.mjs';
const origin = 'https://example.workers.dev';
const team = 'example.cloudflareaccess.com';
const env = {ACCESS_TEAM_DOMAIN:team,ACCESS_AUD:'test-aud',OWNER_EMAIL:'owner@example.com',STRAVA_CLIENT_ID:'fake',STRAVA_CLIENT_SECRET:'fake',STRAVA_REDIRECT_URI:origin+'/oauth/callback'};
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const keys = await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk = {...await crypto.subtle.exportKey('jwk', keys.publicKey),kid:'key'};
async function token(overrides={}) {
  const data = `${b64({alg:'RS256',kid:'key'})}.${b64({iss:'https://'+team,aud:['test-aud'],email:'owner@example.com',exp:Math.floor(Date.now()/1000)+600,...overrides})}`;
  return data+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(data))).toString('base64url');
}
const request = (path, jwt, init={}) => new Request(origin+path,{...init,headers:{...init.headers,...(jwt?{'Cf-Access-Jwt-Assertion':jwt}:{})}});
test('rejects missing JWT before touching storage',async()=>{ const res=await worker.fetch(request('/api/activities'),env); assert.equal(res.status,401); });
test('rejects missing security configuration',async()=>{ assert.equal((await worker.fetch(request('/'),{})).status,503); });
test('fails closed for wrong identity, audience, expired or bad signature',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({keys:[jwk]}));
  for(const claims of [{email:'other@example.com'},{aud:['wrong']},{exp:0}]) assert.equal((await worker.fetch(request('/',await token(claims)),env)).status,403);
  const jwt=await token(); const parts=jwt.split('.');parts[2]=(parts[2][0]==='A'?'B':'A')+parts[2].slice(1);assert.equal((await worker.fetch(request('/',parts.join('.')),env)).status,403);
});
test('OAuth requests only read scopes and rejects bad state',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({keys:[jwk]}));
  const jwt=await token(); const e={...env,AUTH_DB:{}};
  const res=await worker.fetch(request('/oauth/start',jwt),e);
  assert.equal(res.status,303); assert.match(res.headers.get('set-cookie'),/Secure; HttpOnly; Path=\/; SameSite=Lax/);
  const auth=new URL(res.headers.get('location'));assert.equal(auth.origin,'https://www.strava.com');assert.equal(auth.searchParams.get('scope'),'read,activity:read');assert.ok(auth.searchParams.get('state'));
  assert.equal((await worker.fetch(request('/oauth/callback?code=example&state=bad',jwt),e)).status,400);
});
test('export preserves missing fields and units, omits location and personal text',()=>{
  assert.deepEqual(selectFields({id:1,distance:1234.5,average_heartrate:null,description:'private',map:{polyline:'secret'},start_latlng:[1,2]}),{id:1,distance:1234.5});
});
test('authenticated activity export and pagination',async t=>{
  let call=0;
  t.mock.method(globalThis,'fetch',async (url,opts)=>{ if(String(url).endsWith('/certs')) return Response.json({keys:[jwk]}); call++;assert.equal(opts.headers.Authorization,'Bearer mock-access');assert.match(String(url),/page=2&per_page=10/);return Response.json([{id:9,sport_type:'TrailRun',distance:2345,private:true,map:{}},{id:10,sport_type:'Ride'}]); });
  const e={...env,AUTH_DB:{prepare:()=>({first:async()=>({expires_at:Math.floor(Date.now()/1000)+600,access_token:'mock-access'})})}};
  const jwt=await token();const r=await worker.fetch(request('/api/activities?page=2&per_page=10&download=1',jwt),e);
  assert.equal(r.status,200);assert.match(r.headers.get('content-disposition'),/strava-runs-2.json/);assert.equal(r.headers.get('cache-control'),'no-store');const page=await r.json(); assert.deepEqual(page.activities,[{id:9,distance:2345,sport_type:'TrailRun'}]); assert.equal(page.count,1); assert.equal(page.upstream_count,2); assert.equal(page.next_page,3);assert.equal(call,1);
  assert.equal((await worker.fetch(request('/api/activities?page=0',jwt),e)).status,400);
});

test('a page containing only other sports still has a next page; an empty upstream page ends pagination',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(String(url).endsWith('/certs')) return Response.json({keys:[jwk]});
    return Response.json(new URL(url).searchParams.get('page') === '1' ? [{id:2,type:'Walk'}] : []);
  });
  const e={...env,AUTH_DB:{prepare:()=>({first:async()=>({expires_at:Math.floor(Date.now()/1000)+600,access_token:'mock-access'})})}};
  const jwt=await token();
  for(const [page, next, upstream] of [[1,2,1],[2,null,0]]) {
    const response=await worker.fetch(request('/api/activities?page='+page,jwt),e);
    assert.equal(response.status,200);
    const result=await response.json();
    assert.deepEqual(result.activities,[]);
    assert.equal(result.upstream_count,upstream);
    assert.equal(result.next_page,next);
  }
});
test('export keeps only five fields and accepts the legacy type field',()=>{
  assert.deepEqual(selectFields({id:7,type:'Run',start_date:'2026-12-01T00:00:00Z',distance:5000,moving_time:1800,average_cadence:70,average_watts:100,average_heartrate:145}),{id:7,sport_type:'Run',start_date:'2026-12-01T00:00:00Z',distance:5000,moving_time:1800});
});
