import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from '../dist/src/server.js';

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
 assert.deepEqual(data.screens[0].questions,[]);
 assert.equal(data.screens[0].fields[0].decision,null);
 assert.equal(data.screens[0].behaviors[0].decision,null);
 assert.equal(data.screens[0].image.path,'assets/refund.png');
 assert.equal(data.screens[1].fields.length,0);
 assert.throws(()=>cmd(dir,'init'), /すでにあります/);
 assert.equal(cmd(dir,'export'),before);
});
test('empty project can start without a reference image',async t=>{
 const dir=await project(t,false);
 assert.deepEqual(JSON.parse(cmd(dir,'export')),{version:1,screens:[]});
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
 normalized.screens[0].fields[0].decision={decidedAt:'2026-12-06',rationale:'金額の誤認を防ぐ',rejectedOptions:['単位を表示しない'],references:['https://example.invalid/decision/1']};
 normalized.screens[0].behaviors[0].decision={decidedAt:'2026-12-05',rationale:'二重登録を防止する',rejectedOptions:[],references:[]};
 normalized.screens[0].questions=[{id:'amount-tax',targetType:'field',targetId:'amount',question:'金額は税込みですか？',options:['税込み','税抜き'],answer:null}];
 normalized.screens.push({id:'draft-only',title:'画像だけの下書き',category:'試作',description:'',status:'draft',image:{path:'assets/refund.png',alt:'参考'},fields:[],behaviors:[],questions:[]});
 assert.equal((await put({...normalized,version:2})).status,400);
 assert.equal((await put({...normalized,screens:normalized.screens.map((s,i)=>i? s:{...s,status:'unknown'})})).status,400);
 assert.equal((await put({...normalized,screens:normalized.screens.map((s,i)=>i? s:{...s,questions:[{...s.questions[0],targetId:'missing-field'}]})})).status,400);
 assert.equal((await put({...normalized,screens:normalized.screens.map((s,i)=>i? s:{...s,fields:s.fields.map((field,j)=>j?field:{...field,decision:{...field.decision,decidedAt:'2026-02-31'}})})})).status,400);
 assert.equal((await put({...normalized,screens:normalized.screens.map((s,i)=>i? s:{...s,fields:s.fields.map((field,j)=>j?field:{...field,decision:{...field.decision,references:['javascript:alert(1)']}})})})).status,400);
 const updated=await put(normalized);
 assert.equal(updated.status,200);
 const saved=(await updated.json()).data;
 assert.equal(saved.screens[0].status,'confirmed');
 assert.equal(saved.screens[0].questions[0].answer,null);
 assert.deepEqual(saved.screens[0].questions[0].options,['税込み','税抜き']);
 assert.equal(saved.screens[0].fields[0].decision.rationale,'金額の誤認を防ぐ');
 assert.equal(saved.screens[0].behaviors[0].decision.decidedAt,'2026-12-05');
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
 assert.equal(schema.$defs.screen.required.includes('questions'),false);
 assert.deepEqual(schema.$defs.question.properties.targetType.enum,['screen','field','behavior']);
 assert.deepEqual(schema.$defs.question.allOf[0].then.properties.targetId,{const:''});
 assert.equal(schema.$defs.field.required.includes('decision'),false);
 assert.equal(schema.$defs.behavior.required.includes('decision'),false);
 assert.deepEqual(schema.$defs.decision.required,['decidedAt','rationale','rejectedOptions','references']);
 assert.deepEqual(schema.$defs.question.allOf[1].then.properties.targetId,{minLength:1,pattern:'\\S'});
});
test('JSON Schema rejects repeated slashes in image paths',async()=>{
 const schema=JSON.parse(await readFile(new URL('../schemas/screen-specs.schema.json',import.meta.url),'utf8'));
 const pattern=new RegExp(schema.$defs.image.properties.path.pattern);
 assert.equal(pattern.test('assets/ref.png'),true);
 assert.equal(pattern.test('assets/images/ref.png'),true);
 assert.equal(pattern.test('assets//ref.png'),false);
 assert.equal(pattern.test('assets/images//ref.png'),false);
});
