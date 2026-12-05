import type { IncomingMessage, ServerResponse, OutgoingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { errorCode } from './types.js';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { AppError, LIMIT, bounded, readSpecs, writeSpecs, readImage, writeImage } from './storage.js';

const ui = fileURLToPath(new URL('../ui/',import.meta.url));
const staticAssets: Record<string, [string, string]> = {'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
const headers = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'Referrer-Policy':'no-referrer'
};
function plain(res: ServerResponse, status: number, type: string, body: string | Uint8Array, other: OutgoingHttpHeaders = {}) { res.writeHead(status,{...headers,...other,'Content-Type':type});res.end(body); }
function json(res: ServerResponse, status: number, data: unknown, other?: OutgoingHttpHeaders) { plain(res,status,'application/json; charset=utf-8',JSON.stringify(data),other); }
async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[]=[];let bytes=0;
  for await (const c of req) {
    bytes+=c.length;
    if(bytes>LIMIT+4096) throw new AppError(413,'送信内容が大きすぎます。');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AppError(400,'送信されたJSONが正しくありません。'); }
}
async function imageBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[]=[];let bytes=0;
  for await (const c of req) {
    bytes+=c.length;
    if(bytes>5*1024*1024) throw new AppError(413,'画像は1枚5 MiB以下にしてください。');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
export async function start(project: string,{port=4173}: { port?: number } = {}) {
  await readSpecs(project);
  const token=randomBytes(24).toString('base64url');
  let queued: Promise<unknown> = Promise.resolve();
  let origin = '';
  const s=createServer(async(req,res)=>{
    try {
      const host=origin?.slice('http://'.length);
      if (req.headers.host !== host) return json(res,403,{error:'ローカルURLから開いてください。'});
      const u=new URL(req.url ?? '/',origin);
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
      if(req.method==='POST' && u.pathname==='/api/image'){
        const type=req.headers['content-type'];
        if(req.headers.origin!==origin||req.headers['x-screen-specs-token']!==token||typeof type!=='string') return json(res,403,{error:'編集ページを再読み込みしてください。'});
        const asset=await writeImage(project,type,await imageBody(req));
        return json(res,201,asset);
      }
      if(req.method==='PUT' && u.pathname==='/api/specs'){
        if(req.headers.origin!==origin||req.headers['x-screen-specs-token']!==token||req.headers['content-type']!=='application/json') return json(res,403,{error:'編集ページを再読み込みしてください。'});
        const b=await body(req);
        if(!b || typeof b !== 'object' || !('revision' in b) || !('data' in b) || typeof b.revision!=='string')return json(res,400,{error:'保存前に仕様書を読み込んでください。'});
        const { data, revision } = b;
        const job=queued.then(()=>writeSpecs(project,data,revision));
        queued=job.catch(()=>{});
        return json(res,200,{...await job,token});
      }
      json(res,404,{error:'見つかりません。'});
    } catch(e) {
      if(!res.headersSent&&!res.destroyed)json(res,e instanceof AppError ? e.status : (errorCode(e)==='ENOENT'?404:500),{error:e instanceof AppError?e.message:errorCode(e)==='ENOENT'?'ファイルが見つかりません。':'ローカルファイルを処理できませんでした。'});
    }
  });
  await new Promise<void>((ok,bad)=>{s.once('error',bad);s.listen(port,'127.0.0.1',()=>{s.off('error',bad);origin='http://127.0.0.1:'+(s.address() as AddressInfo).port;ok();});});
  return {server:s, origin};
}
