import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { put, get, list, del } from '@vercel/blob';
const COOKIE='katito_owner_session', MAX_AGE=28800;
const sign=exp=>createHmac('sha256',process.env.KATITO_SESSION_SECRET||'').update(String(exp)).digest('hex');
function authorized(req){
 if(!process.env.KATITO_SESSION_SECRET)return false;
 const c=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));
 if(!c)return false;
 const [exp,sig]=(c.slice(COOKIE.length+1)).split('.');
 if(!/^\d+$/.test(exp)||+exp<Date.now()||!/^[a-f0-9]{64}$/.test(sig||''))return false;
 return timingSafeEqual(Buffer.from(sig),Buffer.from(sign(exp)));
}
const reply=(res,status,data)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.status(status).json(data);};
const text=(x,n=300)=>typeof x==='string'?x.trim().slice(0,n):'';
const validId=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/.test(x);
function normal(d,id){
 return {id,nombre:text(d.nombre,150),telefono:text(d.telefono,40),email:text(d.email,160),nacimiento:text(d.nacimiento,20),registro:text(d.registro,20),redes:text(d.redes,160),piel:text(d.piel,80),alergias:text(d.alergias,500),reacciones:text(d.reacciones,500),necesidades:text(d.necesidades,500),notas:text(d.notas,2000),cuidados:text(d.cuidados,1000),productos:text(d.productos,1000),evitar:text(d.evitar,1000),ultima:text(d.ultima,20),proxima:text(d.proxima,20),frecuentes:text(d.frecuentes,300),servicios:Array.isArray(d.servicios)?d.servicios.slice(0,100).map(s=>({fecha:text(s.fecha,20),servicio:text(s.servicio,150),productos:text(s.productos,500),precio:Number.isFinite(+s.precio)?Math.max(0,Math.min(99999,+s.precio)):0,proxima:text(s.proxima,20)})):[],sugerencias:Array.isArray(d.sugerencias)?d.sugerencias.slice(0,100).map(s=>({servicio:text(s.servicio,150),fecha:text(s.fecha,20),nota:text(s.nota,500),estado:text(s.estado,40)})):[],actualizado:new Date().toISOString()};
}
async function readAll(){
 let cursor=null,blobs=[];do{const r=await list({prefix:'katito-clientes/',limit:1000,...(cursor?{cursor}:{})});blobs.push(...r.blobs);cursor=r.hasMore?r.cursor:null;}while(cursor);
 const entries=await Promise.all(blobs.map(async b=>{try{const f=await get(b.pathname,{access:'private'});return f?JSON.parse(await new Response(f.stream).text()):null;}catch(e){console.error('read client',e);return null;}}));
 return entries.filter(Boolean).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
}
export default async function handler(req,res){
 try{
  if(req.method==='POST'&&req.query.action==='login'){
   if(!process.env.KATITO_OWNER_PASSWORD||!process.env.KATITO_SESSION_SECRET)return reply(res,503,{error:'Acceso sin configurar'});
   const actual=Buffer.from(process.env.KATITO_OWNER_PASSWORD),submitted=Buffer.from(String(req.body?.password||''));
   if(actual.length!==submitted.length||!timingSafeEqual(actual,submitted))return reply(res,401,{error:'Contraseña incorrecta'});
   const exp=Date.now()+MAX_AGE*1000;
   res.setHeader('Set-Cookie',COOKIE+'='+exp+'.'+sign(exp)+'; HttpOnly; Secure; SameSite=Strict; Path=/api/clientes; Max-Age='+MAX_AGE);
   return reply(res,200,{ok:true});
  }
  if(req.method==='POST'&&req.query.action==='logout'){
   res.setHeader('Set-Cookie',COOKIE+'=; HttpOnly; Secure; SameSite=Strict; Path=/api/clientes; Max-Age=0');return reply(res,200,{ok:true});
  }
  if(!authorized(req))return reply(res,401,{error:'Inicia sesión'});
  if(req.method==='GET')return reply(res,200,{clients:await readAll()});
  if(req.method==='POST'){
   const id=validId(req.body?.id)?req.body.id:randomUUID();
   const d=normal(req.body||{},id);
   if(!d.nombre)return reply(res,400,{error:'Escribe el nombre de la clienta'});
   await put('katito-clientes/'+id+'.json',JSON.stringify(d),{access:'private',allowOverwrite:true,addRandomSuffix:false,contentType:'application/json'});
   return reply(res,200,{client:d});
  }
  if(req.method==='DELETE'){
   const id=req.query.id;if(!validId(id))return reply(res,400,{error:'ID inválido'});
   await del('katito-clientes/'+id+'.json');return reply(res,200,{ok:true});
  }
  return reply(res,405,{error:'Método no permitido'});
 }catch(e){console.error('Katito client API:',e);return reply(res,500,{error:'Ocurrió un error al guardar. Inténtalo de nuevo.'});}
}
