import type { ApiState, Specs, Screen, Field, Behavior, FieldType } from '../src/types.js';
type Child = Node | string | number | false | null | undefined | Child[];
interface InputOptions { rows?: number; choices?: FieldType[]; check?: boolean; placeholder?: string; required?: boolean; max?: number; pattern?: string }
function by<T extends HTMLElement = HTMLElement>(id: string): T {
 const node = document.getElementById(id);
 if (!node) throw new Error('要素が見つかりません: ' + id);
 return node as T;
}
const fields: FieldType[] = ['text','number','select','boolean','date','other'];
const typeLabels: Record<FieldType, string> = {text:'文字',number:'数値',select:'選択式',boolean:'はい／いいえ',date:'日付',other:'その他'};
const copy = <T,>(x: T): T => structuredClone(x);
let state: ApiState | undefined, selected: string | undefined, editing=false, draft: Screen | null = null, saving=false;
let comparison: { name: string; data: Specs } | null = null;
const list=by('screens'), editor=by('editor'), query=by<HTMLInputElement>('query'), notice=by('status');
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | number | undefined> = {}, ...children: Child[]): HTMLElementTagNameMap[K]{
 const node=document.createElement(tag);
 for (const [key,value] of Object.entries(attrs)) { if(value!==undefined && value!==null) node.setAttribute(key,String(value)); }
 function append(child: Child): void { if (Array.isArray(child)) child.forEach(append); else if(child!==undefined && child!==null && child!==false) node.append(typeof child === 'number' ? String(child) : child); }
 children.forEach(append);
 return node;
}
function action(title: string, cls: string, fn: () => void){
 const b=el('button',{type:'button',class:'button '+cls},title);b.addEventListener('click',fn);return b;
}
function status(text='', error=false){notice.textContent=text; notice.classList.toggle('error',error);}
function focusTitle(){editor.querySelector('h1')?.focus();}
function head(title: string, label: string, actions: Child[], description?: string){
 return el('div',{class:'detail-head'},el('div',{},el('p',{class:'eyebrow'},label),el('h1',{tabindex:'-1'},title),description&&el('p',{class:'lead'},description)),el('div',{class:'row-actions'},actions));
}
function item(label: string,value: string){const w=el('div');w.append(el('dt',{},label),el('dd',{},value||'—'));return w;}
function card(title: string,content: Child,cls=''){return el('section',{class:'card '+cls},el('h2',{},title),content);}
function renderList(){
 if(!state)return;
 const terms=query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const rows=state.data.screens.filter(s=>{
  const searchable=[s.title,s.id,s.category,s.description,...s.fields.map(f=>f.label),...s.behaviors.map(b=>b.title)].join(' ').toLocaleLowerCase();
  return terms.every(t=>searchable.includes(t));
 });
 by('count').textContent=rows.length+'件／全'+state.data.screens.length+'件';
 list.replaceChildren();
 for(const s of rows){
  const b=el('button',{type:'button',class:'tile','aria-current':s.id===selected?'true':undefined},
   el('strong',{},s.title), el('span',{},(s.category||'未分類')+' · '+s.fields.length+'項目 / '+s.behaviors.length+'動作'));
  b.addEventListener('click',()=>{if(saving||s.id===selected)return;if(!leaveEdit())return;selected=s.id;render();focusTitle();});
  list.append(el('li',{},b));
 }
 if(!rows.length)list.append(el('li',{class:'quiet'},'該当する画面がありません。'));
}
function leaveEdit(){if(editing&&!confirm('保存していない編集中の内容を破棄しますか？'))return false;editing=false;draft=null;return true;}
function begin(s: Screen | null){if(saving||!leaveEdit())return;comparison=null;draft=s?copy(s):{id:'',title:'',category:'',description:'',image:null,fields:[],behaviors:[]};editing=true;editingOrigin=s?.id??null;status();render();focusTitle();}
function uniqueRecordIds(records: unknown[]): boolean {
 const ids=new Set<string>();
 return records.every(record=>{
  if(!record||typeof record!=='object'||Array.isArray(record)||!('id' in record)||typeof record.id!=='string'||ids.has(record.id))return false;
  ids.add(record.id);return true;
 });
}
function isRecord(value: unknown): value is Record<string,unknown> {return Boolean(value)&&typeof value==='object'&&!Array.isArray(value);}
function validateComparison(value: unknown): value is Specs {
 if(!isRecord(value))return false;
 const data=value as Partial<Specs>;
 if(data.version!==1 || !Array.isArray(data.screens))return false;
 const ids=new Set<string>();
 return data.screens.every(screen=>{
  if(!isRecord(screen)||typeof screen.id!=='string'||ids.has(screen.id)||typeof screen.title!=='string'||typeof screen.category!=='string'||typeof screen.description!=='string'||!Object.hasOwn(screen,'image')||!(screen.image===null||(isRecord(screen.image)&&typeof screen.image.path==='string'&&typeof screen.image.alt==='string'))||!Array.isArray(screen.fields)||!Array.isArray(screen.behaviors))return false;
  ids.add(screen.id);
  return uniqueRecordIds(screen.fields)&&screen.fields.every(field=>isRecord(field)&&typeof field.label==='string'&&typeof field.type==='string'&&typeof field.required==='boolean'&&typeof field.rules==='string')&&uniqueRecordIds(screen.behaviors)&&screen.behaviors.every(behavior=>isRecord(behavior)&&typeof behavior.title==='string'&&typeof behavior.given==='string'&&typeof behavior.when==='string'&&typeof behavior.then==='string');
 });
}
function displayValue(value: unknown){
 if(value===null)return '未登録';
 if(typeof value==='string')return value||'空欄';
 if(typeof value==='boolean')return value?'はい':'いいえ';
 return JSON.stringify(value);
}
function sameImage(a: Screen['image'],b: Screen['image']): boolean {
 return a===null||b===null ? a===b : a.path===b.path&&a.alt===b.alt;
}
function compareRecords<T extends {id:string}>(before: T[], after: T[], name: string, labels: Record<string,string>): HTMLElement[] {
 const previous=new Map(before.map(item=>[item.id,item]));
 const current=new Map(after.map(item=>[item.id,item]));
 const rows: HTMLElement[]=[];
 for(const item of after){
  const old=previous.get(item.id);
  if(!old){rows.push(el('li',{class:'diff-added'},'追加 · '+name+' · '+item.id));continue;}
  for(const key of Object.keys(item) as Array<keyof T>){
   if(key==='id')continue;
   const oldValue=old[key],newValue=item[key];
   if(JSON.stringify(oldValue)!==JSON.stringify(newValue))rows.push(el('li',{class:'diff-changed'},'変更 · '+name+' · '+item.id+' · '+(labels[String(key)]??String(key))+ '　'+displayValue(oldValue)+' → '+displayValue(newValue)));
  }
 }
 for(const item of before)if(!current.has(item.id))rows.push(el('li',{class:'diff-removed'},'削除 · '+name+' · '+item.id));
 return rows;
}
function renderComparison(){
 if(!comparison||!state)return;
 const rows: HTMLElement[]=[];
 const previous=new Map(comparison.data.screens.map(screen=>[screen.id,screen]));
 const current=new Map(state.data.screens.map(screen=>[screen.id,screen]));
 for(const screen of state.data.screens){
  const old=previous.get(screen.id);
  if(!old){rows.push(el('li',{class:'diff-added'},'追加 · 画面 · '+screen.id+' · '+screen.title));continue;}
  const details: HTMLElement[]=[];
  for(const key of ['title','category','description','image'] as const){
   const changed=key==='image'?!sameImage(old.image,screen.image):old[key]!==screen[key];
   if(changed)details.push(el('li',{class:'diff-changed'},'変更 · 画面 · '+screen.id+' · '+({title:'画面名',category:'カテゴリ',description:'説明',image:'参考画像'}[key])+'　'+displayValue(old[key])+' → '+displayValue(screen[key])));
  }
  details.push(...compareRecords(old.fields,screen.fields,'項目',{label:'項目名',type:'種類',required:'必須',rules:'入力・表示ルール'}));
  details.push(...compareRecords(old.behaviors,screen.behaviors,'動き',{title:'見出し',given:'前提',when:'操作・条件',then:'期待結果'}));
  if(details.length)rows.push(el('li',{class:'diff-screen'},el('h2',{},screen.title+' · '+screen.id),el('ul',{class:'diff-list'},details)));
 }
 for(const screen of comparison.data.screens)if(!current.has(screen.id))rows.push(el('li',{class:'diff-removed'},'削除 · 画面 · '+screen.id+' · '+screen.title));
 const total=rows.reduce((sum,row)=>sum+row.querySelectorAll('li').length+(row.classList.contains('diff-added')||row.classList.contains('diff-removed')?1:0),0);
 editor.replaceChildren(head('仕様の差分','比較元 · '+comparison.name,[action('比較を閉じる','secondary',()=>{comparison=null;render();focusTitle();})]),el('section',{class:'card diff-card'},el('p',{},total?total+'件の変更があります。':'差分はありません。'),rows.length?el('ul',{class:'diff-list'},rows):el('p',{class:'quiet'},'仕様に変更はありません。')));
}
async function compareFile(file: File){
 if(!state || saving)return;
 if(file.size>512*1024){status('比較するJSONが512 KiBを超えています。',true);return;}
 try{
  const parsed: unknown=JSON.parse(await file.text());
  if(!validateComparison(parsed)){status('version 1の画面仕様JSONを選択してください。',true);return;}
  if(!leaveEdit())return;
  comparison={name:file.name,data:parsed};editing=false;draft=null;render();focusTitle();status();
 }catch{status('JSONを読み込めませんでした。ファイル形式を確認してください。',true);}
}
function show(s: Screen){
 const preview=el('div',{class:'preview'});
 if(s.image){
  const img=el('img',{src:'/api/image?'+new URLSearchParams({path:s.image.path}),alt:s.image.alt||'画面の参考画像'});
  img.addEventListener('error',()=>preview.replaceChildren(el('p',{class:'quiet'},'画像ファイルを表示できません。assets/ 内の相対パスを確認してください。')));
  preview.append(img);
 } else preview.append(el('p',{class:'quiet'},'画像未登録'));
 const images=card('参考画像',[preview,s.image&&el('p',{class:'quiet asset-text'},s.image.path)]);
 const defs=card('項目定義',s.fields.length?s.fields.map(f=>el('div',{class:'field'},el('h3',{},f.label+' · '+typeLabels[f.type]+(f.required?' ／ 必須':'')),el('dl',{},item('ID',f.id),item('入力・表示ルール',f.rules)))):el('p',{class:'quiet'},'項目未定義'));
 const behaviors=card('守るべき動き',s.behaviors.length?s.behaviors.map(b=>el('div',{class:'rule'},el('h3',{},b.title),el('dl',{},item('前提',b.given),item('操作・条件',b.when),item('期待する結果',b.then)))):el('p',{class:'quiet'},'動きは未定義'));
 const info=el('p',{class:'quiet'},'ここでは仕様を管理します。テスト実行結果はまだ連携していません。');
 editor.replaceChildren(head(s.title,(s.category||'未分類')+' / '+s.id,[action('編集','primary',()=>begin(s))],s.description),el('div',{class:'grid'},images,el('div',{class:'stack'},defs,behaviors)),info);
}
function input<T extends object, K extends keyof T>(label: string, obj: T, key: K, options: InputOptions = {}){
 const ctrl = options.rows ? el('textarea', {rows: options.rows}) : options.choices ? el('select') : el('input', {type: options.check ? 'checkbox' : 'text', placeholder: options.placeholder});
 if(options.choices) for(const k of options.choices) ctrl.append(el('option',{value:k},typeLabels[k]));
 if(ctrl instanceof HTMLInputElement && options.check) ctrl.checked=Boolean(obj[key]); else ctrl.value=String(obj[key]??'');
 if(options.required) ctrl.required=true;
 if(options.max && !(ctrl instanceof HTMLSelectElement)) ctrl.maxLength=options.max;
 if(options.pattern && ctrl instanceof HTMLInputElement) ctrl.pattern=options.pattern;
 const update=()=>{obj[key]=(ctrl instanceof HTMLInputElement && options.check ? ctrl.checked : ctrl.value) as T[K];};
 ctrl.addEventListener('input',update); ctrl.addEventListener('change',update);
 return options.check?el('label',{class:'check'},ctrl,label):el('label',{},label,ctrl);
}
const slug={required:true,max:64,pattern:'[a-z](?:[a-z0-9]|-){0,63}'};
function edit(){
 if (!draft) return;
 const currentDraft = draft;
 const newScreen=editingOrigin===null;
 const form=el('form',{id:'spec-form'});
 const image = draft.image ?? {path:'',alt:''};
 draft.image=image;
 const idLabel=input('画面ID（英小文字・数字・ハイフン）',draft,'id',slug);
 if(!newScreen)idLabel.querySelector('input')!.readOnly=true;
 const base=card('基本情報',[el('div',{class:'two'},idLabel,input('画面名',draft,'title',{required:true,max:120})),input('カテゴリ',draft,'category',{max:80}),input('画面の説明',draft,'description',{rows:3,max:3000})],'wide');
 const img=card('参考画像',[input('画像の相対パス（任意）',image,'path',{placeholder:'assets/refund.png',max:260}),input('画像の説明（代替テキスト）',image,'alt',{max:240}),el('p',{class:'quiet'},'screen-specs/assets/ に先に画像を置いてください。PNG・JPEG・WebP・GIF対応。')],'wide');
 const groups=<K extends 'fields' | 'behaviors'>(kind: K, noun: string, make: () => Screen[K][number], renderRow: (row: Screen[K][number]) => Child)=>card(noun,[
  ...currentDraft[kind].map((row,index)=>el('fieldset',{'data-kind':kind},el('legend',{},noun+' '+(index+1)),renderRow(row),action('この行を削除','secondary danger',()=>{currentDraft[kind].splice(index,1);edit();}))),
  action('＋ '+noun+'を追加','secondary',()=>{(currentDraft[kind] as (Field | Behavior)[]).push(make());edit();const rows=editor.querySelectorAll('fieldset[data-kind='+kind+']');rows[rows.length-1]?.querySelector('input')?.focus();})
 ],'wide');
 form.append(
  base,img,
  groups('fields','項目',()=>({id:'',label:'',type:'text',required:false,rules:''}), f=>[
   el('div',{class:'two'},input('項目ID',f,'id',slug),input('項目名',f,'label',{required:true,max:100})),
   el('div',{class:'two'},input('種類',f,'type',{choices:fields}),input('必須',f,'required',{check:true})),input('入力・表示ルール',f,'rules',{rows:2,max:2000})]),
  groups('behaviors','動き',()=>({id:'',title:'',given:'',when:'',then:''}),b=>[
   el('div',{class:'two'},input('動きのID',b,'id',slug),input('見出し',b,'title',{required:true,max:120})),
   input('前提（任意）',b,'given',{rows:2,max:1500}),input('操作・条件',b,'when',{rows:2,max:1500,required:true}),input('期待する結果',b,'then',{rows:2,max:1500,required:true})]),
  el('div',{class:'row-actions'},el('button',{type:'submit',class:'button primary',disabled:saving?'':undefined},saving?'保存中…':'保存'),action('キャンセル','secondary',()=>{if(saving||!leaveEdit())return;status();render();focusTitle();}))
 );
 form.addEventListener('submit',save);
 editor.replaceChildren(head(newScreen?'画面を追加':'画面を編集','仕様の編集',[]),form);
}
async function save(e: SubmitEvent){
 e.preventDefault();if(saving || !state || !draft || !(e.currentTarget instanceof HTMLFormElement))return;
 const idx=state.data.screens.findIndex(s=>s.id===selected);
 const original=editingOrigin;
 const next=copy(state.data), s=copy(draft);
 if(!s.image?.path?.trim())s.image=null;
 if(original && idx>=0)next.screens[idx]=s;else next.screens.push(s);
 saving=true;editor.setAttribute('aria-busy','true');const submit=e.currentTarget.querySelector<HTMLButtonElement>('button[type=submit]')!;submit.disabled=true;submit.textContent='保存中…';
 try {
  const res=await fetch('/api/specs',{method:'PUT',headers:{'Content-Type':'application/json','X-Screen-Specs-Token':state.token},body:JSON.stringify({revision:state.revision,data:next})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'保存に失敗しました。');
  state=data; selected=s.id.trim(); editing=false;draft=null; editingOrigin=null;status('仕様書を保存しました。');render();focusTitle();
 }catch(err){status(err instanceof Error ? err.message : '処理に失敗しました。',true);notice.scrollIntoView({block:'nearest'});}
 finally{editor.setAttribute('aria-busy','false');saving=false;submit.disabled=false;submit.textContent='保存';}
}
let editingOrigin: string | null = null;
function render(){
 renderList();
 if(comparison){renderComparison();return;}
 if(editing){edit();return;}
 const s=state?.data?.screens.find(x=>x.id===selected);
 if(s)show(s);else editor.replaceChildren(el('div',{class:'card empty'},el('h1',{tabindex:'-1'},'画面仕様を追加しましょう'),el('p',{class:'quiet'},'画像だけでも登録できます。項目・動きのルールはあとから追加できます。'),action('＋ 画面を作成','primary',()=>begin(null))));
}
query.addEventListener('input',renderList);
by('add-screen').addEventListener('click',()=>begin(null));
by('compare-specs').addEventListener('click',()=>by<HTMLInputElement>('compare-file').click());
by<HTMLInputElement>('compare-file').addEventListener('change',event=>{const file=(event.currentTarget as HTMLInputElement).files?.[0];if(file)void compareFile(file);event.currentTarget instanceof HTMLInputElement&&(event.currentTarget.value='');});
(async()=>{try{
 const r=await fetch('/api/specs');const data=await r.json();
 if(!r.ok)throw Error(data.error||'仕様書を読み込めません。');
 state=data;selected=data.data.screens[0]?.id;editor.setAttribute('aria-busy','false');render();
}catch(err){editor.setAttribute('aria-busy','false');editor.replaceChildren();status(err instanceof Error ? err.message : '処理に失敗しました。',true);}})();

window.addEventListener('beforeunload', event => { if (editing) event.preventDefault(); });
