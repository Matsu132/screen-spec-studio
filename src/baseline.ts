import { execFileSync } from 'node:child_process';
import { mkdir, open, readdir, realpath, lstat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { AppError, LIMIT, bounded, readSpecs, roots, validate } from './storage.js';
import type { Specs } from './types.js';

export interface BaselineInfo { name: string; commit: string; specHash: string; createdAt: string }
interface BaselineFile extends BaselineInfo { version: 1; specs: Specs }
const namePattern=/^[a-z0-9][a-z0-9-]{0,63}$/;
const BASELINE_LIMIT=LIMIT*8;

function checkedName(value: string): string {
  if(!namePattern.test(value))throw new AppError(400,'ベースライン名は英小文字・数字・ハイフンで指定してください。');
  return value;
}

async function baselineFolder(project: string, create: boolean): Promise<string> {
  const {folder}=await roots(project);
  const path=join(folder,'baselines');
  if(create)await mkdir(path,{mode:0o700}).catch(error=>{if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;});
  try {
    const stat=await lstat(path);
    const actual=await realpath(path);
    if(!stat.isDirectory()||stat.isSymbolicLink()||actual!==path)throw new AppError(400,'ベースライン保存先を確認してください。');
  } catch(error) {
    if((error as NodeJS.ErrnoException).code==='ENOENT'&&!create)return path;
    throw error;
  }
  return path;
}

async function commitAt(project: string): Promise<string> {
  try {
    const dirty=execFileSync('git',['status','--porcelain','--','screen-specs/specs.json'],{cwd:project,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    if(dirty)throw new AppError(400,'正確なコミットと結び付けるため、screen-specs/specs.jsonを先にコミットしてください。');
    const value=execFileSync('git',['rev-parse','--verify','HEAD'],{cwd:project,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    if(!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value))throw new Error('invalid commit');
    let committed: Buffer;
    try { committed=execFileSync('git',['show','HEAD:screen-specs/specs.json'],{cwd:project,encoding:'buffer',maxBuffer:LIMIT+1,stdio:['ignore','pipe','ignore']}); }
    catch { throw new AppError(400,'screen-specs/specs.json がGitのコミットに含まれていません。'); }
    const {spec}=await roots(project);
    const current=await bounded(spec,LIMIT);
    if(!committed.equals(current))throw new AppError(400,'Gitのコミット内容と現在の仕様JSONが一致しません。');
    return value;
  } catch(error) {
    if(error instanceof AppError)throw error;
    throw new AppError(400,'ベースラインにはGitのコミットが必要です。先に変更をコミットしてください。');
  }
}

export async function saveBaseline(project: string, requestedName: string): Promise<BaselineInfo> {
  const name=checkedName(requestedName);
  const [{data,revision:specHash},commit]=await Promise.all([readSpecs(project),commitAt(project)]);
  const info={name,commit,specHash,createdAt:new Date().toISOString()};
  const record: BaselineFile={version:1,...info,specs:data};
  const path=join(await baselineFolder(project,true),name+'.json');
  const file=await open(path,'wx',0o600).catch(error=>{
    if((error as NodeJS.ErrnoException).code==='EEXIST')throw new AppError(409,'同じ名前のベースラインがすでにあります。');
    throw error;
  });
  try {
    const contents=JSON.stringify(record,null,2)+'\n';
    if(Buffer.byteLength(contents)>BASELINE_LIMIT)throw new AppError(413,'ベースラインが大きすぎます。');
    await file.writeFile(contents);
  }
  finally { await file.close(); }
  return info;
}

async function readRecord(path: string, name: string): Promise<BaselineFile> {
  let value: unknown;
  try { value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bounded(path,BASELINE_LIMIT))); }
  catch(error) {
    if(error instanceof AppError)throw error;
    throw new AppError(400,'ベースラインのJSONを読み込めません。');
  }
  if(!value||typeof value!=='object'||Array.isArray(value))throw new AppError(400,'ベースラインの形式が不正です。');
  const record=value as Record<string,unknown>;
  if(record.version!==1||record.name!==name||typeof record.commit!=='string'||!/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(record.commit)||typeof record.specHash!=='string'||! /^[0-9a-f]{64}$/.test(record.specHash)||typeof record.createdAt!=='string')throw new AppError(400,'ベースラインの形式が不正です。');
  return {version:1,name,commit:record.commit,specHash:record.specHash,createdAt:record.createdAt,specs:validate(record.specs)};
}

export async function listBaselines(project: string): Promise<BaselineInfo[]> {
  const folder=await baselineFolder(project,false);
  const entries=await readdir(folder,{withFileTypes:true}).catch(error=>{
    if((error as NodeJS.ErrnoException).code==='ENOENT')return [];
    throw error;
  });
  const names=entries.filter(entry=>entry.isFile()&&entry.name.endsWith('.json')).map(entry=>entry.name.slice(0,-5)).filter(name=>namePattern.test(name)).sort();
  return Promise.all(names.map(async name=>{
    const record=await readRecord(join(folder,name+'.json'),name);
    return {name:record.name,commit:record.commit,specHash:record.specHash,createdAt:record.createdAt};
  }));
}

export async function showBaseline(project: string, requestedName: string): Promise<Specs> {
  const name=checkedName(requestedName);
  const folder=await baselineFolder(project,false);
  const path=join(folder,basename(name)+'.json');
  return (await readRecord(path,name)).specs;
}
