import { createServer, type IncomingMessage, type ServerResponse, type OutgoingHttpHeaders } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { AppError, LIMIT, bounded, readSpecs, writeSpecs, readImage } from './storage.js';

import { hasCode } from './errors.js';

const ui = fileURLToPath(new URL('../ui/',import.meta.url));
const staticAssets: Partial<Record<string, [file: string, type: string]>> = {'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8']};
const headers = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'Referrer-Policy':'no-referrer'
};
function plain(res: ServerResponse,status: number,type: string,body: string | Uint8Array,other: OutgoingHttpHeaders = {}) { res.writeHead(status,{...headers,...other,'Content-Type':type});res.end(body); }
function json(res: ServerResponse,status: number,data: unknown,other?: OutgoingHttpHeaders) { plain(res,status,'application/json; charset=utf-8',JSON.stringify(data),other); }
async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];let bytes=0;
  for await (const chunk of req) {
    const c: Buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    bytes+=c.length;
    if(bytes>LIMIT+4096) throw new AppError(413,'送信内容が大きすぎます。');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AppError(400,'送信されたJSONが正しくありません。'); }
}
export async function start(project: string,{port=4173}={}) {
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
      const assetEntry = Object.hasOwn(staticAssets,u.pathname) ? staticAssets[u.pathname] : undefined;
      if(req.method==='GET' && assetEntry){
        const [file,type]=assetEntry;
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
        if(typeof b !== 'object' || b === null || !('data' in b) || !('revision' in b) || typeof b.revision !== 'string')return json(res,400,{error:'保存前に仕様書を読み込んでください。'});
        const { data, revision } = b;
        const job=queued.then(()=>writeSpecs(project,data,revision));
        queued=job.catch(()=>{});
        return json(res,200,{...await job,token});
      }
      json(res,404,{error:'見つかりません。'});
    } catch(e) {
      if(!res.headersSent&&!res.destroyed)json(res,e instanceof AppError ? e.status : hasCode(e,'ENOENT') ? 404 : 500,{error:e instanceof AppError?e.message:hasCode(e,'ENOENT')?'ファイルが見つかりません。':'ローカルファイルを処理できませんでした。'});
    }
  });
  await new Promise<void>((ok,bad)=>{
    s.once('error',bad);
    s.listen(port,'127.0.0.1',()=>{
      s.off('error',bad);
      const address = s.address();
      if (!address || typeof address === 'string') {
        s.close();
        bad(new Error('ローカルポートを取得できませんでした。'));
        return;
      }
      origin = 'http://127.0.0.1:' + address.port;
      ok();
    });
  });
  return {server:s, origin};
}
