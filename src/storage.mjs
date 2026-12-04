import { constants } from 'node:fs';
import { mkdir, realpath, open, rename, unlink } from 'node:fs/promises';
import { resolve, join, basename, extname, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

export const LIMIT = 512 * 1024;
const imageTypes = { '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif' };
export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function assert(ok, message) { if (!ok) throw new AppError(400, message); }
function str(v, n, label, required = false) {
  assert(typeof v === 'string' && v.length <= n && (!required || v.trim()), label + 'を確認してください。');
  return v.trim();
}
function id(v, label) {
  const s = str(v, 64, label, true);
  assert(/^[a-z][a-z0-9-]{0,63}$/.test(s), label + 'は英小文字から始め、英小文字・数字・ハイフンで指定してください。');
  return s;
}
function list(v, n, label) {
  assert(Array.isArray(v) && v.length <= n, label + 'の件数を確認してください。');
  return v;
}
function obj(v, label) {
  assert(v && typeof v === 'object' && !Array.isArray(v), label + 'の形式を確認してください。');
  return v;
}
function unique(v,label) {
  assert(new Set(v.map(x=>x.id)).size === v.length, label + 'のIDが重複しています。');
  return v;
}
export function assetPath(v) {
  const p = str(v, 260, '画像パス', true);
  assert(p.startsWith('assets/') && p.split('/').every(x => x && x !== '.' && x !== '..' && !/[\\:\u0000-\u001f\u007f]/u.test(x)) && imageTypes[extname(p).toLowerCase()], '画像は assets/ 内のPNG・JPEG・WebP・GIFを指定してください。');
  return p;
}
export function validate(input) {
  const x = obj(input,'仕様'); assert(x.version === 1, '仕様書のversionは1を指定してください。');
  return { version:1, screens: unique(list(x.screens, 200,'画面').map(s=>{
    obj(s,'画面');
    const fields = unique(list(s.fields, 80,'項目').map(f=>{
      obj(f,'項目'); assert(typeof f.required === 'boolean', '必須の指定が不正です。');
      const type = str(f.type,32,'項目の種類',true);
      assert(['text','number','select','boolean','date','other'].includes(type),'項目の種類が未対応です。');
      return {id:id(f.id,'項目ID'),label:str(f.label,100,'項目名',true),type,required:f.required,rules:str(f.rules,2000,'項目ルール')};
    }),'項目');
    const behaviors = unique(list(s.behaviors,80,'動き').map(b=>{
      obj(b,'動き');
      return {id:id(b.id,'動きのID'),title:str(b.title,120,'動きのタイトル',true),given:str(b.given,1500,'前提'),when:str(b.when,1500,'操作・条件',true),then:str(b.then,1500,'期待する結果',true)};
    }),'動き');
    const image = s.image === null ? null : {path:assetPath(obj(s.image,'画像').path),alt:str(s.image.alt,240,'画像の説明')};
    return {id:id(s.id,'画面ID'),title:str(s.title,120,'画面名',true),category:str(s.category,80,'カテゴリ'),description:str(s.description,3000,'画面の説明'),image,fields,behaviors};
  }),'画面') };
}
export async function bounded(path,max) {
  const f = await open(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await f.stat();
    if (!stat.isFile() || stat.size > max) throw new AppError(413,'ファイルが大きすぎるか通常ファイルではありません。');
    const bytes = Buffer.alloc(max + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const {bytesRead} = await f.read(bytes,offset,bytes.length-offset,null);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset > max) throw new AppError(413,'ファイルが大きすぎます。');
    return bytes.subarray(0,offset);
  } finally { await f.close(); }
}
export async function roots(project) {
  const p = await realpath(resolve(project));
  const expected = join(p,'screen-specs');
  let folder;
  try { folder = await realpath(expected); }
  catch (e) { if(e.code==='ENOENT') throw new AppError(404,'先に screen-specs init を実行してください。'); throw e; }
  if (folder !== expected) throw new AppError(400,'screen-specs の保存先を確認してください。');
  return {folder, spec:join(folder,'specs.json')};
}
export async function readSpecs(project) {
  const {spec} = await roots(project);
  const bytes = await bounded(spec,LIMIT);
  let data;
  try { data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
  catch { throw new AppError(400,'screen-specs/specs.json が有効なUTF-8 JSONではありません。'); }
  return {data:validate(data),revision:createHash('sha256').update(bytes).digest('hex')};
}
export async function writeSpecs(project, data, revision) {
  const normalized = validate(data); const {folder,spec} = await roots(project);
  const bytes = Buffer.from(JSON.stringify(normalized,null,2)+'\n');
  if (bytes.length > LIMIT) throw new AppError(413,'仕様書が512 KiBを超えています。');
  const temp = join(folder,'.'+basename(spec)+'.'+randomUUID());
  const f = await open(temp,'wx',0o600);
  try {
    try { await f.writeFile(bytes); }
    finally { await f.close(); }
    if ((await readSpecs(project)).revision !== revision) throw new AppError(409,'ファイルが別の場所で変更されました。下書きを退避してから再読み込みしてください。');
    await rename(temp,spec);
  } finally { await unlink(temp).catch(()=>{}); }
  return readSpecs(project);
}
export async function readImage(project, path) {
  const p = assetPath(path);
  const {folder} = await roots(project);
  const assets = join(folder,'assets');
  const expected = join(folder,p);
  const real = await realpath(expected);
  if (!real.startsWith(assets+sep) || real !== expected) throw new AppError(400,'画像は assets/ 内の通常ファイルを指定してください。');
  const data = await bounded(real,5 * 1024 * 1024);
  return {data, type:imageTypes[extname(real).toLowerCase()]};
}
export async function init(project, demo, templates) {
  const dir = join(await realpath(resolve(project)),'screen-specs');
  try { await mkdir(dir); }
  catch(e) { if(e.code==='EEXIST') throw new AppError(409,'screen-specs はすでにあります。既存の内容は変更しません。'); throw e; }
  await mkdir(join(dir,'assets'));
  const writeNew = async (path,bytes) => { const f=await open(path,'wx',0o600); try {await f.writeFile(bytes);} finally {await f.close();} };
  if (demo) {
    await writeNew(join(dir,'assets','refund.png'),await bounded(join(templates,'refund.png'),5*1024*1024));
    await writeNew(join(dir,'specs.json'),await bounded(join(templates,'demo.json'),LIMIT));
  } else {
    await writeNew(join(dir,'specs.json'),'{"version":1,"screens":[]}\n');
  }
}
