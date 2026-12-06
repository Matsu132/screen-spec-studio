import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from '../dist/src/server.js';
import {formatCsv,importCsv} from '../dist/src/csv.js';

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
 assert.equal(data.screens[0].image.path,'assets/refund.png');
 assert.equal(data.screens[1].fields.length,0);
 assert.throws(()=>cmd(dir,'init'), /すでにあります/);
 assert.equal(cmd(dir,'export'),before);
});
test('empty project can start without a reference image',async t=>{
 const dir=await project(t,false);
 assert.deepEqual(JSON.parse(cmd(dir,'export')),{version:1,screens:[]});
});
test('CSV export and import update matching records while preserving other screen details',async t=>{
 const dir=await project(t,true);
 const csv=cmd(dir,'export','--format','csv');
 assert.match(csv,/^screen_id,screen_title,category,description,field_id,field_label,field_type,required,rules\r\n/);
 const path=join(dir,'spec-import.csv');
 await writeFile(path,'screen_id,screen_title,category,description,field_id,field_label,field_type,required,rules\r\nrefund-new,"返金,申請",決済,"説明, 続き",requester,申請者,text,true,"A ""quoted"" rule"\r\nnew-screen,新しい画面,,,,,,,\r\n');
 assert.match(cmd(dir,'import','--format','csv',path),/画面 2 件、項目 1 件/);
 const specs=JSON.parse(cmd(dir,'export'));
 const updated=specs.screens.find(s=>s.id==='refund-new');
 assert.equal(updated.title,'返金,申請');
 assert.equal(updated.description,'説明, 続き');
 assert.equal(updated.image.path,'assets/refund.png');
 assert.equal(updated.behaviors.length,2);
 assert.equal(updated.fields.find(f=>f.id==='requester').rules,'A "quoted" rule');
 assert.equal(specs.screens.find(s=>s.id==='new-screen').fields.length,0);
 const before=cmd(dir,'export');
 await writeFile(path,'screen_id,screen_title,category,description,field_id,field_label,field_type,required,rules\r\ninvalid-screen,失敗,,,field,項目,unknown,true,\r\n');
 assert.throws(()=>cmd(dir,'import','--format','csv',path));
 assert.equal(cmd(dir,'export'),before);
});
test('CSV spreadsheet exports neutralize formulas and the importer rejects malformed quoted cells',()=>{
 const specs={version:1,screens:[{id:'screen-one',title:'=1+1',category:'+1+1',description:'@SUM(A1:A2)',image:null,fields:[],behaviors:[]}]};
 const csv=formatCsv(specs);
 assert.ok(csv.includes("screen-one,'=1+1,'+1+1,'@SUM(A1:A2),"));
 const restored=importCsv(csv,{version:1,screens:[]}).data.screens[0];
 assert.equal(restored.title,'=1+1');
 assert.equal(restored.category,'+1+1');
 assert.equal(restored.description,'@SUM(A1:A2)');
 const header='screen_id,screen_title,category,description,field_id,field_label,field_type,required,rules';
 assert.throws(()=>importCsv(header+'\r\nscreen-one,"title"x,category,description,,,,,\r\n',{version:1,screens:[]}),/閉じ引用符/);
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
 normalized.screens.push({id:'draft-only',title:'画像だけの下書き',category:'試作',description:'',image:{path:'assets/refund.png',alt:'参考'},fields:[],behaviors:[]});
 assert.equal((await put({...normalized,version:2})).status,400);
 const updated=await put(normalized);
 assert.equal(updated.status,200);
 assert.equal((await put()).status,409);
 const exported=await fetch(origin+'/api/export');
 assert.match(exported.headers.get('content-disposition'),/attachment/);
 assert.deepEqual(await exported.json(),normalized);
 assert.deepEqual(JSON.parse(cmd(dir,'export')),normalized);
});
