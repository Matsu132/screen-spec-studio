import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { AppError, LIMIT, bounded, readSpecs, writeSpecs, readImage } from './storage.mjs';

const ui = fileURLToPath(new URL('../ui/',import.meta.url));
const staticAssets = {'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
const headers = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'Referrer-Policy':'no-referrer'
};
function plain(res,status,type,body,other={}) { res.writeHead(status,{...headers,...other,'Content-Type':type});res.end(body); }
function json(res,status,data,other) { plain(res,status,'application/json; charset=utf-8',JSON.stringify(data),other); }
async function body(req) {
  const chunks=[];let bytes=0;
  for await (const c of req) {
    bytes+=c.length;
    if(bytes>LIMIT+4096) throw new AppError(413,'送信内容が大きすぎます。');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AppError(400,'送信されたJSONが正しくありません。'); }
}
export async function start(project,{port=4173}={}) {
  await readSpecs(project);
  const token=randomBytes(24).toString('base64url');
  let queued=Promise.resolve(), origin;
  const s=createServer(async(req,res)=>{
    try {
      const host=origin?.slice('http://'.length);
      if (req.headers.host !== host) return json(res,403,{error:'ローカルURLから開いてください。'});
      const u=new URL(req.url,origin);
      if (u.origin!==origin) return json(res,403,{error:'ローカルURLから開いてください。'});
      if(req.method==='GET' && Object.hasOwn(staticAssets,u.pathname)){
        const [file,type]=staticAssets[u.pathname];
        return plain(res,200,type,await bounded(join(ui,file),512*1024));
      }
      if(req.method==='GET' && u.pathname==='/api/specs') {
        const state = await readSpecs(project); return json(res,200,{...state,token});
      }
      if(req.method==='GET' && u.pathname==='/api/export') {
        const {data}=await readSpecs(project);return json(res,200,data,{'Content-Disposition':'attachment; filename="screen-specs.json"'});
      }
      if(req.method==='GET' && u.pathname==='/api/image'){
        const asset=await readImage(project,u.searchParams.get('path'));return plain(res,200,asset.type,asset.data);
      }
      if(req.method==='PUT' && u.pathname==='/api/specs'){
        if(req.headers.origin!==origin||req.headers['x-screen-specs-token']!==token||req.headers['content-type']!=='application/json') return json(res,403,{error:'編集ページを再読み込みしてください。'});
        const b=await body(req);
        if(!b || typeof b.revision!=='string')return json(res,400,{error:'保存前に仕様書を読み込んでください。'});
        const job=queued.then(()=>writeSpecs(project,b.data,b.revision));
        queued=job.catch(()=>{});
        return json(res,200,{...await job,token});
      }
      json(res,404,{error:'見つかりません。'});
    } catch(e) {
      if(!res.headersSent&&!res.destroyed)json(res,e.status ?? (e.code==='ENOENT'?404:500),{error:e instanceof AppError?e.message:e.code==='ENOENT'?'ファイルが見つかりません。':'ローカルファイルを処理できませんでした。'});
    }
  });
  await new Promise((ok,bad)=>{s.once('error',bad);s.listen(port,'127.0.0.1',()=>{s.off('error',bad);origin='http://127.0.0.1:'+s.address().port;ok();});});
  return {server:s, origin};
}
