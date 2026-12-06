import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {mkdtemp,rm,readFile,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from '../dist/src/server.js';

const cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
const cmd=(cwd,...args)=>execFileSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
async function project(t,demo){
 const dir=await mkdtemp(join(tmpdir(),'screen-specs-test-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 cmd(dir,'init',...(demo?['--demo']:[]));
 return dir;
}
test('init is explicit, demo exported as structured JSON, existing files kept',async t=>{
 const dir=await project(t,true);
 const before=cmd(dir,'export');
 const data=JSON.parse(before);
 assert.equal(data.screens[0].status,'draft');
 assert.equal(data.screens[0].image.path,'assets/refund.png');
 assert.equal(data.screens[1].fields.length,0);
 assert.throws(()=>cmd(dir,'init'), /すでにあります/);
 assert.equal(cmd(dir,'export'),before);
});
test('empty project can start without a reference image',async t=>{
 const dir=await project(t,false);
 assert.deepEqual(JSON.parse(cmd(dir,'export')),{version:1,screens:[]});
});
test('named baselines retain a committed spec snapshot and hash',async t=>{
 const dir=await project(t,true);
 git(dir,'init','-q');git(dir,'config','user.name','Screen Specs Test');git(dir,'config','user.email','screen-specs@example.invalid');
 git(dir,'add','screen-specs/specs.json');git(dir,'commit','-m','release specification');
 const expected=JSON.parse(cmd(dir,'export'));
 const commit=git(dir,'rev-parse','HEAD');
 const bytes=await readFile(join(dir,'screen-specs','specs.json'));
 const hash=createHash('sha256').update(bytes).digest('hex');
 assert.match(cmd(dir,'baseline','save','release-1'),/release-1/);
 assert.match(cmd(dir,'baseline','list'),new RegExp('release-1\\t'+commit+'\\t'+hash));
 assert.deepEqual(JSON.parse(cmd(dir,'baseline','show','release-1')),expected);
 assert.throws(()=>cmd(dir,'baseline','save','release-1'));
 assert.deepEqual(await readdir(join(dir,'screen-specs','baselines')),['release-1.json']);
 assert.throws(()=>cmd(dir,'baseline','save','../unsafe'));
});
test('baseline requires the spec in Git and reads snapshots near the spec size limit',async t=>{
 const ignored=await project(t,true);
 git(ignored,'init','-q');git(ignored,'config','user.name','Screen Specs Test');git(ignored,'config','user.email','screen-specs@example.invalid');
 await writeFile(join(ignored,'.gitignore'),'screen-specs/\n');git(ignored,'add','.gitignore');git(ignored,'commit','-m','ignore local specs');
 assert.throws(()=>cmd(ignored,'baseline','save','ignored-spec'));

 const dir=await project(t,false);
 git(dir,'init','-q');git(dir,'config','user.name','Screen Specs Test');git(dir,'config','user.email','screen-specs@example.invalid');
 const data={version:1,screens:Array.from({length:3},(_,screenIndex)=>({id:'screen-'+screenIndex,title:'Large spec',category:'',description:'',status:'draft',image:null,fields:Array.from({length:80},(_,fieldIndex)=>({id:'field-'+fieldIndex,label:'Field',type:'text',required:false,rules:'x'.repeat(1900)})),behaviors:[]}))};
 const specPath=join(dir,'screen-specs','specs.json');await writeFile(specPath,JSON.stringify(data,null,2)+'\n');
 const bytes=await readFile(specPath);assert.ok(bytes.length<512*1024&&bytes.length>450*1024);
 git(dir,'add','screen-specs/specs.json');git(dir,'commit','-m','large specification');
 cmd(dir,'baseline','save','large-release');
 assert.match(cmd(dir,'baseline','list'),/large-release/);
 assert.deepEqual(JSON.parse(cmd(dir,'baseline','show','large-release')),data);
});
test('local HTTP loads UI and PNG; writes match export and older drafts are rejected',async t=>{
 const dir=await project(t,true);
 const {server,origin}=await start(dir,{port:0});
 t.after(()=>new Promise(ok=>server.close(ok)));
 assert.equal(server.address().address,'127.0.0.1');
 const root=await fetch(origin);
 assert.match(await root.text(),/Screen Specs/);
 const script=await fetch(origin+'/app.js');
 assert.match(script.headers.get('content-type'),/javascript/);
 assert.match(await script.text(),/function renderList/);
 const css=await fetch(origin+'/style.css');
 assert.equal(css.status,200);
 assert.match(await css.text(),/prefers-reduced-motion/);
 const img=await fetch(origin+'/api/image?path=assets%2Frefund.png');
 assert.equal(img.headers.get('content-type'),'image/png');
 assert.deepEqual([...new Uint8Array(await img.arrayBuffer()).slice(0,8)],[137,80,78,71,13,10,26,10]);
 const missing=await fetch(origin+'/api/image?path=assets%2Fabsent.png');
 assert.equal(missing.status,404);
 const read=await (await fetch(origin+'/api/specs')).json();
 const put=(data=read.data,revision=read.revision)=>fetch(origin+'/api/specs',{method:'PUT',
  headers:{Origin:origin,'Content-Type':'application/json','X-Screen-Specs-Token':read.token},
  body:JSON.stringify({data,revision})});
 const normalized=structuredClone(read.data);
 normalized.screens[0].title='返金を登録する（確認済み）';
 normalized.screens[0].status='confirmed';
 normalized.screens.push({id:'draft-only',title:'画像だけの下書き',category:'試作',description:'',status:'draft',image:{path:'assets/refund.png',alt:'参考'},fields:[],behaviors:[]});
 assert.equal((await put({...normalized,version:2})).status,400);
 assert.equal((await put({...normalized,screens:normalized.screens.map((s,i)=>i? s:{...s,status:'unknown'})})).status,400);
 const updated=await put(normalized);
 assert.equal(updated.status,200);
 assert.equal((await updated.json()).data.screens[0].status,'confirmed');
 assert.equal((await put()).status,409);
 const exported=await fetch(origin+'/api/export');
 assert.match(exported.headers.get('content-disposition'),/attachment/);
 assert.deepEqual(await exported.json(),normalized);
 assert.deepEqual(JSON.parse(cmd(dir,'export')),normalized);
});
test('status schema preserves the supported workflow states as an optional property',async()=>{
 const schema=JSON.parse(await readFile(new URL('../schemas/screen-specs.schema.json',import.meta.url),'utf8'));
 assert.equal(schema.$defs.screen.required.includes('status'),false);
 assert.deepEqual(schema.$defs.screen.properties.status.enum,['draft','review','confirmed']);
});
test('JSON Schema rejects repeated slashes in image paths',async()=>{
 const schema=JSON.parse(await readFile(new URL('../schemas/screen-specs.schema.json',import.meta.url),'utf8'));
 const pattern=new RegExp(schema.$defs.image.properties.path.pattern);
 assert.equal(pattern.test('assets/ref.png'),true);
 assert.equal(pattern.test('assets/images/ref.png'),true);
 assert.equal(pattern.test('assets//ref.png'),false);
 assert.equal(pattern.test('assets/images//ref.png'),false);
});
