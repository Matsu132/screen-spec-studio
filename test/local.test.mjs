import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from '../dist/src/server.js';
import {formatMarkdown} from '../dist/src/markdown.js';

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
 const markdown=cmd(dir,'export','--format','markdown');
 assert.match(markdown,/^# 画面仕様書/m);
 assert.match(markdown,/\| 金額 \| number \| はい \| 1円以上の整数を入力する。 \|/);
 assert.match(markdown,/assets\/refund\.png/);
 const imageReference=markdown.match(/!\[[^\]]*\]\(([^)]+)\)/)?.[1];
 assert.ok(imageReference);
 assert.equal(existsSync(resolve(dir,'screen-specs',imageReference)),true);
 assert.throws(()=>cmd(dir,'init'), /すでにあります/);
 assert.equal(cmd(dir,'export'),before);
});
test('empty project can start without a reference image',async t=>{
 const dir=await project(t,false);
 assert.deepEqual(JSON.parse(cmd(dir,'export')),{version:1,screens:[]});
});
test('Markdown safely escapes image alt text and path delimiters',()=>{
 const markdown=formatMarkdown({version:1,screens:[{id:'test',title:'test',category:'',description:'',image:{path:'assets/refund).png',alt:'foo](https://example.invalid/pixel.png)'},fields:[],behaviors:[]}]});
 assert.match(markdown,/!\[foo\\\]\(https:\/\/example\.invalid\/pixel\.png\)\]\(assets\/refund%29\.png\)/);
 assert.doesNotMatch(markdown,/!\[foo\]\(https:\/\/example\.invalid\/pixel\.png\)/);
});
test('Markdown free text cannot introduce remote image syntax',()=>{
 const markdown=formatMarkdown({version:1,screens:[{id:'test',title:'test',category:'',description:'![screen](https://example.invalid/screen.png)',image:null,fields:[{id:'field',label:'Field',type:'text',required:false,rules:'![field](https://example.invalid/field.png)'}],behaviors:[]}]});
 assert.match(markdown,/\\!\[screen\]\(https:\/\/example\.invalid\/screen\.png\)/);
 assert.match(markdown,/\\!\[field\]\(https:\/\/example\.invalid\/field\.png\)/);
 assert.doesNotMatch(markdown,/\n- 説明: !\[/);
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
