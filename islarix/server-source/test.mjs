import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';

process.env.DB=':memory:';
process.env.PORT='0';
process.env.HOST='127.0.0.1';

const {server,db}=await import('./server.mjs');
if(!server.listening) await once(server,'listening');
const address=server.address();
const base='http://127.0.0.1:'+address.port;

const api=async(method,path,token='',body)=>{
  const headers={};
  if(token) headers.authorization='Bearer '+token;
  if(body!==undefined) headers['content-type']='application/json';
  const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  let data={};
  try{data=await response.json()}catch{}
  return {status:response.status,data};
};
const register=async name=>{
  const r=await api('POST','/register','',{name,password:'clave-larga-123'});
  assert.equal(r.status,200,JSON.stringify(r.data));
  assert.equal(typeof r.data.token,'string');
  return r.data.token;
};

try {
  // Accounts and initial authentication.
  const ana=await register('ana');
  const beto=await register('beto');
  const carla=await register('carla');
  const reviewer=await register('reviewer');
  db.prepare('UPDATE users SET reviewer=1 WHERE name=?').run('reviewer');

  const anaMe=await api('GET','/me',ana);
  const betoMe=await api('GET','/me',beto);
  assert.equal(anaMe.status,200);
  assert.equal(betoMe.status,200);
  const anaId=anaMe.data.id, betoId=betoMe.data.id, carlaId=(await api('GET','/me',carla)).data.id;

  // Clan creation and join request.
  const created=await api('POST','/clans',ana,{name:'Rojo',side:'offensive'});
  assert.equal(created.status,200,JSON.stringify(created.data));
  const clanId=created.data.id;
  assert.equal((await api('POST','/join',beto,{clan:clanId})).status,200);
  assert.equal((await api('POST','/accept-request',ana,{user:betoId})).status,200);

  // Mission must count evidence submitted after the mission was created.
  const mission=await api('POST','/missions',ana,{title:'Laboratorio inicial',specialty:'Red Team',goal:1});
  assert.equal(mission.status,200,JSON.stringify(mission.data));

  // Role and membership authorization.
  assert.equal((await api('POST','/expel',beto,{user:anaId})).status,403);
  assert.equal((await api('POST','/role',ana,{user:betoId,role:'commander'})).status,403);
  assert.equal((await api('POST','/role',ana,{user:betoId,role:'specialist'})).status,403);

  // Evidence submission, approval, XP and mission progress.
  const evidence=await api('POST','/evidence',beto,{type:'lab',specialty:'Red Team',url:'https://example.com/lab-1'});
  assert.equal(evidence.status,200,JSON.stringify(evidence.data));
  assert.equal((await api('POST','/evidence',beto,{type:'lab',specialty:'Red Team',url:'https://example.com/lab-1'})).status,400);
  assert.equal((await api('POST','/review',beto,{id:evidence.data.id,approve:true})).status,403);
  assert.equal((await api('POST','/review',reviewer,{id:evidence.data.id,approve:true})).status,200);

  const updatedBeto=await api('GET','/me',beto);
  assert.equal(updatedBeto.data.xp,50);
  assert.equal(updatedBeto.data.history[0].status,'approved');
  const clan=await api('GET','/clan',ana);
  assert.equal(clan.status,200);
  assert.equal(clan.data.missions[0].progress,1);

  // XP-based role threshold and rankings.
  assert.equal((await api('POST','/role',ana,{user:betoId,role:'specialist'})).status,200);
  assert.equal((await api('POST','/role',ana,{user:betoId,role:'commander'})).status,403);
  const userRanking=await api('GET','/rankings?by=users');
  assert.equal(userRanking.status,200);
  assert.equal(userRanking.data[0].xp,50);
  const clanRanking=await api('GET','/rankings?by=clans');
  assert.equal(clanRanking.status,200);
  assert.equal(clanRanking.data[0].xp,50);

  // Invitation acceptance and messaging.
  assert.equal((await api('POST','/invite',ana,{user:carlaId})).status,200);
  assert.equal((await api('POST','/accept-invite',carla,{clan:clanId})).status,200);
  assert.equal((await api('POST','/messages',carla,{body:'Hola clan'})).status,200);
  const messages=await api('GET','/messages',ana);
  assert.equal(messages.status,200);
  assert.equal(messages.data[0].body,'Hola clan');

  // Logout revokes only the supplied session token.
  assert.equal((await api('POST','/logout',carla,{})).status,200);
  assert.equal((await api('GET','/me',carla)).status,401);
  const login=await api('POST','/login','',{name:'carla',password:'clave-larga-123'});
  assert.equal(login.status,200);
  assert.equal((await api('GET','/me',login.data.token)).status,200);

  // Expired sessions are rejected.
  const tokenHash=createHash('sha256').update(login.data.token).digest('hex');
  db.prepare('UPDATE sessions SET expires=? WHERE token=?').run(Date.now()-1,tokenHash);
  assert.equal((await api('GET','/me',login.data.token)).status,401);

  console.log('ISLARYX API TESTS: OK');
} finally {
  await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
}
