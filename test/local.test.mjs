import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from '../dist/src/server.js';
import {categoryLabel,filterScreens,screenCategories} from '../dist/src/filter.js';

const cli=fileURLToPath(new URL('../dist/src/cli.js',import.meta.url));
const cmd=(cwd,...args)=>execFileSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});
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
test('category named all remains selectable separately from the all-categories filter',()=>{
 const screens=[{id:'one',title:'All category',category:'all',description:'',status:'draft',image:null,fields:[],behaviors:[]},{id:'two',title:'Other',category:'other',description:'',status:'draft',image:null,fields:[],behaviors:[]}];
 assert.deepEqual(filterScreens(screens,'','all','all').map(screen=>screen.id),['one']);
 assert.deepEqual(filterScreens(screens,'',null,'all').map(screen=>screen.id),['one','two']);
 assert.deepEqual(screenCategories(screens),['all','other']);
});
test('empty and literal 未分類 categories have distinct labels',()=>{
 assert.deepEqual(['','未分類'].map(categoryLabel),['（空欄）','未分類']);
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
 const filterModule=await fetch(origin+'/src/filter.js');
 assert.equal(filterModule.status,200);
 assert.match(filterModule.headers.get('content-type'),/javascript/);
 assert.match(await filterModule.text(),/function filterScreens/);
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
test('category and status filters combine with existing text search',async t=>{
 const dir=await project(t,true);
 const specs=JSON.parse(cmd(dir,'export'));
 specs.screens[1].status='confirmed';
 assert.deepEqual(screenCategories(specs.screens),['返金']);
 assert.deepEqual(filterScreens(specs.screens,'一覧','返金','confirmed').map(s=>s.id),['refund-list']);
 assert.deepEqual(filterScreens(specs.screens,'一覧','all','draft'),[]);
 assert.deepEqual(filterScreens(specs.screens,'一覧','unknown','all'),[]);
});
test('JSON Schema rejects repeated slashes in image paths',async()=>{
 const schema=JSON.parse(await readFile(new URL('../schemas/screen-specs.schema.json',import.meta.url),'utf8'));
 const pattern=new RegExp(schema.$defs.image.properties.path.pattern);
 assert.equal(pattern.test('assets/ref.png'),true);
 assert.equal(pattern.test('assets/images/ref.png'),true);
 assert.equal(pattern.test('assets//ref.png'),false);
 assert.equal(pattern.test('assets/images//ref.png'),false);
});
