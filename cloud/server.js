import Excel from 'exceljs/dist/exceljs.min.js';
const excelLibrary=()=>Excel;
const securityHeaders={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const json=(body,status=200)=>Response.json(body,{status,headers:securityHeaders});
class ClientError extends Error{constructor(message,status=400){super(message);this.status=status}}
const limit=4096;
const randomKey=()=>crypto.randomUUID()+crypto.randomUUID();
async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
const cookie=(token,seconds)=>new Response('{}',{headers:{...securityHeaders,'content-type':'application/json','set-cookie':'__Host-flow='+token+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+seconds}});
async function signIn(request,db){
 const {username,password,activation}=await readBody(request);
 const email=key(username),now=Date.now(),ip=await digest(request.headers.get('CF-Connecting-IP')||'local');
 if(!/^[a-f0-9]{64}$/.test(password)||email.length>120)fail('Sign-in failed.',401);
 const entry=await db.prepare('INSERT INTO attempts(ip,n,until) VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET n=CASE WHEN until<? THEN 1 ELSE n+1 END,until=CASE WHEN until<? THEN excluded.until ELSE until END RETURNING n').bind(ip,now+300000,now,now).first();
 if(entry.n>12)fail('Too many attempts. Try again in five minutes.',429);
 const row=await db.prepare('SELECT * FROM auth WHERE email=?').bind(email).first();
 const deny=()=>fail('Check your username, password or activation link.',401);
 if(!row)deny();
 if(row.salt===null){
  if(!activation||row.expires<now||row.digest!==await digest(activation))deny();
  const salt='owner:'+randomKey();
  const changed=await db.prepare('UPDATE auth SET salt=?,digest=?,expires=NULL WHERE email=? AND salt IS NULL AND digest=?').bind(salt,await digest(salt+password),email,row.digest).run();
  if(!changed.meta.changes)deny();
 }else if(row.digest!==await digest(row.salt+password))deny();
 const token=randomKey();
 await db.batch([db.prepare('DELETE FROM attempts WHERE ip=? OR until<?').bind(ip,now),db.prepare('DELETE FROM sessions WHERE expires<?').bind(now),db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await digest(token),email,now+28800000)]);
 return cookie(token,28800);
}
async function route(request,env){
 const url=new URL(request.url),p=url.pathname,db=env.DB;
 if(!['GET','HEAD','POST'].includes(request.method))fail('Method unavailable.',405);
 if(request.method==='POST'){
  if(request.headers.get('origin')!==url.origin)fail('Use this site to submit.',403);
  if(p==='/api/sign-in')return signIn(request,db);
 }
 if(['/sign-in','/style.css','/signin.js','/derive.js','/mark.svg','/assets/dm-sans.ttf'].includes(p))return asset(request,env,p==='/sign-in'?'/signin.html':p);
 const raw=request.headers.get('cookie')?.match(/(?:^|; *)__Host-flow=([a-f0-9-]{72})(?:;|$)/)?.[1];
 const token=raw?await digest(raw):null;
 const person=token && await db.prepare('SELECT a.email,a.salt FROM sessions s JOIN auth a ON s.email=a.email WHERE s.token=? AND s.expires>?').bind(token,Date.now()).first();
 if(!person)return p==='/'||p==='/bulk'?Response.redirect(url.origin+'/sign-in',303):json({error:'Sign in first.'},401);
 if(p==='/api/sign-out'&&request.method==='POST'){
  await db.prepare('DELETE FROM sessions WHERE token=?').bind(token).run();
  return cookie('',0);
 }
 person.id=person.email;
 person.owner=person.salt.startsWith('owner:');
 if(['/backup','/balances.csv','/statement.xlsx'].includes(p))url.pathname='/api'+p;
 if(url.pathname.startsWith('/api/'))return jobWorkApi(request,env,url,person);
 return asset(request,env,p==='/'?'/index.html':p==='/bulk'?'/bulk.html':p);
}
async function asset(request,env,path){
 const r=await env.ASSETS.fetch(new Request(new URL(path,request.url),request));
 return new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...securityHeaders}});
}
export default {async fetch(request,env){
 try{return await route(request,env)}catch(e){
  if(e instanceof ClientError)return json({error:e.message},e.status);
  console.error(e.name,e.message?.slice(0,100));
  return json({error:'Unable to complete this action. Refresh and try again.'},500);
 }
}};
async function readBody(request, maxSize = limit) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new ClientError("Use JSON for this request.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new ClientError("This request needs a body.");
  let length = 0;
  let contents = "";
  const decoder = new TextDecoder();
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxSize) {
      await reader.cancel();
      throw new ClientError("The submitted file is too large.", 413);
    }
    contents += decoder.decode(value, {stream: true});
  }
  let result;
  try {
    result = JSON.parse(contents + decoder.decode());
  } catch {
    throw new ClientError("Could not read the submitted fields.");
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new ClientError("Invalid fields.");
  return result;
}
