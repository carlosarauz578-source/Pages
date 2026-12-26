import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scryptSync,timingSafeEqual,createHash} from 'node:crypto';
import {mkdirSync} from 'node:fs';

export const db=new DatabaseSync(process.env.DB||'islaryx.db');
db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL,salt TEXT,hash TEXT,bio TEXT DEFAULT '',reviewer INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER REFERENCES users,expires INTEGER);
CREATE TABLE IF NOT EXISTS clans(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL,side TEXT CHECK(side IN('offensive','defensive')));
CREATE TABLE IF NOT EXISTS members(user INTEGER PRIMARY KEY REFERENCES users,clan INTEGER REFERENCES clans,role TEXT);
CREATE TABLE IF NOT EXISTS requests(user INTEGER REFERENCES users,clan INTEGER REFERENCES clans,kind TEXT,PRIMARY KEY(user,clan));
CREATE TABLE IF NOT EXISTS evidence(id INTEGER PRIMARY KEY,user INTEGER REFERENCES users,clan INTEGER,type TEXT,specialty TEXT,url TEXT,status TEXT DEFAULT 'pending',xp INTEGER DEFAULT 0,reviewer INTEGER,season TEXT,at INTEGER,submitted_at INTEGER,reviewed_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS ev_url ON evidence(url) WHERE status!='rejected';
CREATE TABLE IF NOT EXISTS missions(id INTEGER PRIMARY KEY,clan INTEGER REFERENCES clans,title TEXT,specialty TEXT,goal INTEGER,at INTEGER);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,clan INTEGER,user INTEGER,body TEXT,at INTEGER);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,clan INTEGER,user INTEGER,what TEXT,at INTEGER);`);

const SPEC={offensive:['Penetration Testing','Red Team','Exploit Development','Web Security','Adversary Simulation'],defensive:['SOC','DFIR','Threat Hunting','Blue Team','Incident Response']};
const XP={github:100,lab:50,certification:200,challenge:75,contribution:80,assessment:150};
const RANK={member:1,specialist:2,commander:3,leader:4};
const q=(s,...a)=>db.prepare(s).all(...a),one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a);
const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(e){try{db.exec('ROLLBACK')}catch{}throw e}};
const evidenceColumns=new Set(db.prepare('PRAGMA table_info(evidence)').all().map(c=>c.name));
if(!evidenceColumns.has('submitted_at'))db.exec('ALTER TABLE evidence ADD COLUMN submitted_at INTEGER');
if(!evidenceColumns.has('reviewed_at'))db.exec('ALTER TABLE evidence ADD COLUMN reviewed_at INTEGER');
// Backfill from the legacy timestamp. Older reviewed records may already contain the review time;
// their original submission time cannot be reconstructed.
db.exec('UPDATE evidence SET submitted_at=at WHERE submitted_at IS NULL AND at IS NOT NULL');
const fail=(code,msg)=>{throw Object.assign(new Error(msg),{code})};
const need=(c,msg,code=400)=>c||fail(code,msg);
const text=(v,max,min=1)=>{need(typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max,'Texto no válido');return v.trim()};
const sha=t=>createHash('sha256').update(t).digest('hex');
const season=(d=new Date())=>`${d.getUTCFullYear()}-T${Math.floor(d.getUTCMonth()/3)+1}`;
const level=xp=>Math.floor(Math.sqrt(xp/100))+1;
const userXp=id=>one("SELECT COALESCE(SUM(xp),0) n FROM evidence WHERE user=? AND status='approved'",id).n;
const log=(clan,user,what)=>run('INSERT INTO events(clan,user,what,at) VALUES(?,?,?,?)',clan,user,what,Date.now());
const mine=(u,min='member')=>{const m=one('SELECT * FROM members WHERE user=?',u.id);need(m&&RANK[m.role]>=RANK[min],'Sin permiso',403);return m};
const join=(user,clan)=>transaction(()=>{need(one('SELECT 1 x FROM clans WHERE id=?',clan),'Clan inexistente',404);need(!one('SELECT 1 x FROM members WHERE user=?',user),'Ya pertenece a un clan');run("INSERT INTO members VALUES(?,?,'member')",user,clan);run('DELETE FROM requests WHERE user=?',user);log(clan,user,'ingreso');return{ok:true}});
const tries=new Map();

function session(id){const now=Date.now();run('DELETE FROM sessions WHERE expires<=?',now);const t=randomBytes(32).toString('hex');run('INSERT INTO sessions VALUES(?,?,?)',sha(t),id,now+7*864e5);return{token:t}}

const routes={
 'POST /register':(u,b)=>{const name=text(b.name,30,3),pw=text(b.password,200,12),salt=randomBytes(16).toString('hex');need(!one('SELECT 1 x FROM users WHERE name=?',name),'Nombre en uso');
  const r=run('INSERT INTO users(name,salt,hash) VALUES(?,?,?)',name,salt,scryptSync(pw,salt,64).toString('hex'));return session(r.lastInsertRowid)},
 'POST /login':(u,b,p,ip)=>{const now=Date.now(),k=ip+'|'+b.name;for(const [key,times] of tries){const fresh=times.filter(t=>now-t<9e5);if(fresh.length)tries.set(key,fresh);else tries.delete(key)}if(tries.size>10000){const oldest=[...tries.entries()].sort((a,b)=>(a[1][0]||0)-(b[1][0]||0)).slice(0,tries.size-10000);for(const [key] of oldest)tries.delete(key)}const a=(tries.get(k)||[]).filter(t=>now-t<9e5);need(a.length<5,'Demasiados intentos, espera 15 minutos',429);
  const x=one('SELECT * FROM users WHERE name=?',text(b.name,30)),h=scryptSync(text(b.password,200),x?.salt||'-',64);
  if(!x||!timingSafeEqual(h,Buffer.from(x.hash,'hex'))){tries.set(k,[...a,now]);fail(401,'Credenciales no válidas')}tries.delete(k);return session(x.id)},
 'POST /logout':(u,b,p,ip,tokenHash)=>{run('DELETE FROM sessions WHERE token=? AND user=?',tokenHash,u.id);return{ok:true}}, 
 'GET /me':u=>{const xp=userXp(u.id);return{id:u.id,name:u.name,bio:u.bio,xp,level:level(xp),clan:one('SELECT clan,role FROM members WHERE user=?',u.id)||null,history:q('SELECT type,specialty,url,status,xp,season FROM evidence WHERE user=?',u.id),invitations:q("SELECT clan FROM requests WHERE user=? AND kind='invite'",u.id)}},
 'POST /profile':(u,b)=>{run('UPDATE users SET bio=? WHERE id=?',text(b.bio,500,0),u.id);return{ok:true}},
 'POST /clans':(u,b)=>transaction(()=>{need(SPEC[b.side],'Bando no válido');need(!one('SELECT 1 x FROM members WHERE user=?',u.id),'Ya pertenece a un clan');const name=text(b.name,30,3);need(!one('SELECT 1 x FROM clans WHERE name=?',name),'Nombre en uso');
  const id=run('INSERT INTO clans(name,side) VALUES(?,?)',name,b.side).lastInsertRowid;run("INSERT INTO members VALUES(?,?,'leader')",u.id,id);log(id,u.id,'clan creado');return{id}}),
 'GET /clan':u=>{const {clan}=mine(u),c=one('SELECT * FROM clans WHERE id=?',clan),xp=one("SELECT COALESCE(SUM(xp),0) n FROM evidence WHERE clan=? AND status='approved'",clan).n;
  return{...c,xp,level:level(xp),members:q('SELECT u.id,u.name,m.role FROM members m JOIN users u ON u.id=m.user WHERE m.clan=?',clan),
   towers:q("SELECT specialty,COUNT(*) evidences,SUM(xp) xp FROM evidence WHERE clan=? AND status='approved' GROUP BY specialty",clan).map(t=>({...t,level:level(t.xp)})),
   missions:q("SELECT m.*,(SELECT COUNT(*) FROM evidence e WHERE e.clan=m.clan AND e.specialty=m.specialty AND e.status='approved' AND e.submitted_at>=m.at) progress FROM missions m WHERE clan=?",clan),
   requests:q("SELECT user FROM requests WHERE clan=? AND kind='join'",clan),history:q('SELECT user,what,at FROM events WHERE clan=? ORDER BY id DESC LIMIT 50',clan)}},
 'POST /join':(u,b)=>{need(one('SELECT 1 x FROM clans WHERE id=?',b.clan),'Clan inexistente',404);need(!one('SELECT 1 x FROM members WHERE user=?',u.id),'Ya pertenece a un clan');run("INSERT OR IGNORE INTO requests VALUES(?,?,'join')",u.id,b.clan);return{ok:true}},
 'POST /invite':(u,b)=>{const {clan}=mine(u,'commander');need(one('SELECT 1 x FROM users WHERE id=?',b.user),'Usuario inexistente',404);run("INSERT OR IGNORE INTO requests VALUES(?,?,'invite')",b.user,clan);return{ok:true}},
 'POST /accept-invite':(u,b)=>{need(one("SELECT 1 x FROM requests WHERE user=? AND clan=? AND kind='invite'",u.id,b.clan),'No hay invitación',404);join(u.id,b.clan);return{ok:true}},
 'POST /accept-request':(u,b)=>{const {clan}=mine(u,'commander');need(one("SELECT 1 x FROM requests WHERE user=? AND clan=? AND kind='join'",b.user,clan),'No hay solicitud',404);join(b.user,clan);return{ok:true}},
 'POST /expel':(u,b)=>transaction(()=>{const me=mine(u,'commander'),t=one('SELECT * FROM members WHERE user=? AND clan=?',b.user,me.clan);need(t&&RANK[t.role]<RANK[me.role],'Sin permiso',403);run('DELETE FROM members WHERE user=? AND clan=?',b.user,me.clan);log(me.clan,b.user,'expulsado');return{ok:true}}),
 'POST /leave':u=>transaction(()=>{const m=mine(u);need(m.role!=='leader','Transfiere el liderazgo primero');run('DELETE FROM members WHERE user=? AND clan=?',u.id,m.clan);log(m.clan,u.id,'salida');return{ok:true}}),
 'POST /role':(u,b)=>transaction(()=>{const {clan}=mine(u,'leader');need(RANK[b.role]&&b.user!==u.id&&one('SELECT 1 x FROM members WHERE user=? AND clan=?',b.user,clan),'Cambio no válido');
  const xp=userXp(b.user);need(b.role==='member'||(b.role==='specialist'?xp>0:xp>=300),'Faltan méritos verificados',403);
  if(b.role==='leader')run("UPDATE members SET role='commander' WHERE user=? AND clan=?",u.id,clan);run('UPDATE members SET role=? WHERE user=? AND clan=?',b.role,b.user,clan);log(clan,b.user,'rol: '+b.role);return{ok:true}}),
 'POST /evidence':(u,b)=>{const m=mine(u),{side}=one('SELECT side FROM clans WHERE id=?',m.clan);need(XP[b.type]&&SPEC[side].includes(b.specialty),'Tipo o especialidad no válidos');const url=text(b.url,300);need(URL.canParse(url)&&url.startsWith('https://'),'Se requiere un enlace https');need(!one("SELECT 1 x FROM evidence WHERE url=? AND status!='rejected'",url),'Evidencia ya registrada');
  const now=Date.now();return{id:run('INSERT INTO evidence(user,clan,type,specialty,url,at,submitted_at) VALUES(?,?,?,?,?,?,?)',u.id,m.clan,b.type,b.specialty,url,now,now).lastInsertRowid}}, 
 'GET /review':u=>{need(u.reviewer,'Sin permiso',403);return q("SELECT * FROM evidence WHERE status='pending'")},
 'POST /review':(u,b)=>transaction(()=>{need(u.reviewer,'Sin permiso',403);const e=one("SELECT * FROM evidence WHERE id=? AND status='pending'",b.id);need(e,'No encontrada',404);
  need(e.user!==u.id&&one('SELECT clan FROM members WHERE user=?',u.id)?.clan!==e.clan,'Conflicto de interés',403);const ok=b.approve===true;
  run('UPDATE evidence SET status=?,xp=?,reviewer=?,season=?,reviewed_at=? WHERE id=?',ok?'approved':'rejected',ok?XP[e.type]:0,u.id,season(),Date.now(),e.id);log(e.clan,e.user,ok?'evidencia aprobada':'evidencia rechazada');return{ok:true}}),
 'POST /missions':(u,b)=>{const {clan}=mine(u,'commander'),{side}=one('SELECT side FROM clans WHERE id=?',clan);need(SPEC[side].includes(b.specialty)&&Number.isInteger(b.goal)&&b.goal>0&&b.goal<=100,'Misión no válida');return{id:run('INSERT INTO missions(clan,title,specialty,goal,at) VALUES(?,?,?,?,?)',clan,text(b.title,80),b.specialty,b.goal,Date.now()).lastInsertRowid}},
 'GET /messages':u=>q('SELECT user,body,at FROM messages WHERE clan=? ORDER BY id DESC LIMIT 100',mine(u).clan),
 'POST /messages':(u,b)=>{run('INSERT INTO messages(clan,user,body,at) VALUES(?,?,?,?)',mine(u).clan,u.id,text(b.body,1000),Date.now());return{ok:true}},
 // /rankings?by=users|clans&side=&specialty=&season=
 'GET /rankings':(u,b,p)=>{const clans=p.get('by')==='clans',w=["e.status='approved'"],a=[];
  for(const [k,col] of[['side','c.side'],['specialty','e.specialty'],['season','e.season']])if(p.get(k)){w.push(col+'=?');a.push(p.get(k))}
  return q(`SELECT ${clans?'c.name':'u.name'} name,SUM(e.xp) xp FROM evidence e JOIN clans c ON c.id=e.clan JOIN users u ON u.id=e.user WHERE ${w.join(' AND ')} GROUP BY ${clans?'c.id':'u.id'} ORDER BY xp DESC LIMIT 100`,...a)}
};
const open=['POST /register','POST /login','GET /rankings'];

export const server=http.createServer(async(req,res)=>{
 const send=(c,d)=>{res.writeHead(c,{'content-type':'application/json','access-control-allow-origin':process.env.ORIGIN||'http://localhost:8080','access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'authorization,content-type','access-control-max-age':'600','vary':'Origin'});res.end(JSON.stringify(d))};
 try{if(req.method==='OPTIONS')return send(200,{});
  const url=new URL(req.url,'http://x'),key=req.method+' '+url.pathname,fn=routes[key];need(fn,'No existe',404);
  let raw='';for await(const c of req){raw+=c;need(raw.length<1e4,'Demasiado grande',413)}
  let body={};try{body=JSON.parse(raw||'{}')||{}}catch{fail(400,'JSON no válido')}
  const tok=(req.headers.authorization||'').replace('Bearer ',''),user=one('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user WHERE token=? AND expires>?',sha(tok),Date.now());
  need(user||open.includes(key),'Inicia sesión',401);
  send(200,fn(user,body,url.searchParams,req.socket.remoteAddress,sha(tok)));
 }catch(e){if(!(e.code>=400&&e.code<500))console.error(e);send(e.code>=400&&e.code<500?e.code:500,{error:e.code<500?e.message:'Error interno'})}
});

const [cmd,arg]=process.argv.slice(2);
if(cmd==='reviewer'){console.log(run('UPDATE users SET reviewer=1 WHERE name=?',arg).changes?'Revisor asignado':'Usuario no encontrado')}
else if(cmd==='backup'){mkdirSync('backups',{recursive:true});const f=`backups/islaryx-${Date.now()}.db`;db.exec(`VACUUM INTO '${f}'`);console.log(f)}
else {const port=process.env.PORT===undefined?3000:Number(process.env.PORT);server.listen(port,process.env.HOST||'127.0.0.1')}
