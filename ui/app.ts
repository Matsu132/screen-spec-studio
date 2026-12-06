import type { ApiState, Screen, Field, Behavior, FieldType, SpecStatus, OpenQuestion, QuestionTargetType, DecisionRecord } from '../src/types.js';
type Child = Node | string | number | false | null | undefined | Child[];
interface InputOptions { rows?: number; choices?: FieldType[]; check?: boolean; date?: boolean; placeholder?: string; required?: boolean; max?: number; pattern?: string; questionTarget?: 'field'|'behavior' }
function by<T extends HTMLElement = HTMLElement>(id: string): T {
 const node = document.getElementById(id);
 if (!node) throw new Error('要素が見つかりません: ' + id);
 return node as T;
}
const fields: FieldType[] = ['text','number','select','boolean','date','other'];
const statuses: SpecStatus[] = ['draft','review','confirmed'];
const statusLabels: Record<SpecStatus,string> = {draft:'下書き',review:'レビュー待ち',confirmed:'確定'};
const questionTargets: QuestionTargetType[] = ['screen','field','behavior'];
const questionTargetLabels: Record<QuestionTargetType,string> = {screen:'画面全体',field:'項目',behavior:'動き'};
const typeLabels: Record<FieldType, string> = {text:'文字',number:'数値',select:'選択式',boolean:'はい／いいえ',date:'日付',other:'その他'};
const copy = <T,>(x: T): T => structuredClone(x);
let state: ApiState | undefined, selected: string | undefined, editing=false, draft: Screen | null = null, saving=false;
const list=by('screens'), editor=by('editor'), query=by<HTMLInputElement>('query'), statusFilter=by<HTMLSelectElement>('status-filter'), questionFilter=by<HTMLSelectElement>('question-filter'), notice=by('status');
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
  if(statusFilter.value!=='all'&&s.status!==statusFilter.value)return false;
  const unresolved=s.questions.filter(question=>question.answer===null).length;
  if(questionFilter.value==='open'&&!unresolved)return false;
  if(questionFilter.value==='none'&&unresolved)return false;
  const searchable=[s.title,s.id,s.category,s.description,...s.fields.map(f=>f.label),...s.behaviors.map(b=>b.title),...s.questions.map(q=>q.question)].join(' ').toLocaleLowerCase();
  return terms.every(t=>searchable.includes(t));
 });
 by('count').textContent=rows.length+'件／全'+state.data.screens.length+'件';
 list.replaceChildren();
 for(const s of rows){
  const openQuestions=s.questions.filter(question=>question.answer===null).length;
  const b=el('button',{type:'button',class:'tile','aria-current':s.id===selected?'true':undefined},
   el('strong',{},s.title), el('span',{class:'state-pill'},statusLabels[s.status]), openQuestions>0&&el('span',{class:'state-pill overdue'},'未回答 '+openQuestions+'件'), el('span',{},(s.category||'未分類')+' · '+s.fields.length+'項目 / '+s.behaviors.length+'動作'));
  b.addEventListener('click',()=>{if(saving||s.id===selected)return;if(!leaveEdit())return;selected=s.id;render();focusTitle();});
  list.append(el('li',{},b));
 }
 if(!rows.length)list.append(el('li',{class:'quiet'},'該当する画面がありません。'));
}
function leaveEdit(){if(editing&&!confirm('保存していない編集中の内容を破棄しますか？'))return false;editing=false;draft=null;return true;}
function begin(s: Screen | null){if(saving||!leaveEdit())return;draft=s?copy(s):{id:'',title:'',category:'',description:'',status:'draft',image:null,fields:[],behaviors:[],questions:[]};editing=true;editingOrigin=s?.id??null;status();render();focusTitle();}
function show(s: Screen){
 const preview=el('div',{class:'preview'});
 if(s.image){
  const img=el('img',{src:'/api/image?'+new URLSearchParams({path:s.image.path}),alt:s.image.alt||'画面の参考画像'});
  img.addEventListener('error',()=>preview.replaceChildren(el('p',{class:'quiet'},'画像ファイルを表示できません。assets/ 内の相対パスを確認してください。')));
  preview.append(img);
 } else preview.append(el('p',{class:'quiet'},'画像未登録'));
 const images=card('参考画像',[preview,s.image&&el('p',{class:'quiet asset-text'},s.image.path)]);
 const defs=card('項目定義',s.fields.length?s.fields.map(f=>el('div',{class:'field'},el('h3',{},f.label+' · '+typeLabels[f.type]+(f.required?' ／ 必須':'')),el('dl',{},item('ID',f.id),item('入力・表示ルール',f.rules)),decisionSummary(f.decision))):el('p',{class:'quiet'},'項目未定義'));
 const behaviors=card('守るべき動き',s.behaviors.length?s.behaviors.map(b=>el('div',{class:'rule'},el('h3',{},b.title),el('dl',{},item('前提',b.given),item('操作・条件',b.when),item('期待する結果',b.then)),decisionSummary(b.decision))):el('p',{class:'quiet'},'動きは未定義'));
 const questions=card('確認事項',s.questions.length?s.questions.map(q=>{
  const target=q.targetType==='screen'?'画面全体':q.targetType==='field'?s.fields.find(f=>f.id===q.targetId)?.label??q.targetId:s.behaviors.find(b=>b.id===q.targetId)?.title??q.targetId;
  return el('div',{class:'question',id:'question-'+q.id},el('h3',{},q.question),el('p',{class:'quiet'},questionTargetLabels[q.targetType]+' · '+target+' · '+(q.answer===null?'未回答':'回答済み')),
   q.options.length?el('p',{},'選択肢: '+q.options.join(' / ')):null,
   q.answer!==null&&el('p',{},'回答: '+q.answer));
 }):el('p',{class:'quiet'},'未決事項はありません。'));
 const info=el('p',{class:'quiet'},'ここでは仕様を管理します。テスト実行結果はまだ連携していません。');
 editor.replaceChildren(head(s.title,statusLabels[s.status]+' / '+(s.category||'未分類')+' / '+s.id,[action('編集','primary',()=>begin(s))],s.description),el('div',{class:'grid'},images,el('div',{class:'stack'},defs,behaviors,questions)),info);
}
function decisionSummary(decision: DecisionRecord | null): Child {
 if(!decision)return null;
 return el('div',{class:'decision-summary'},el('h3',{},'意思決定'),el('dl',{},item('決定日',decision.decidedAt),item('採用理由',decision.rationale)),
  decision.rejectedOptions.length?el('p',{},'却下案: '+decision.rejectedOptions.join(' / ')):null,
  decision.references.length?el('ul',{class:'decision-links'},decision.references.map(reference=>el('li',{},el('a',{href:reference,rel:'noreferrer'},reference)))):null);
}
function input<T extends object, K extends keyof T>(label: string, obj: T, key: K, options: InputOptions = {}){
 const ctrl = options.rows ? el('textarea', {rows: options.rows}) : options.choices ? el('select') : el('input', {type: options.check ? 'checkbox' : options.date ? 'date' : 'text', placeholder: options.placeholder});
 if(options.choices) for(const k of options.choices) ctrl.append(el('option',{value:k},typeLabels[k]));
 if(ctrl instanceof HTMLInputElement && options.check) ctrl.checked=Boolean(obj[key]); else ctrl.value=String(obj[key]??'');
 if(options.required) ctrl.required=true;
 if(options.max && !(ctrl instanceof HTMLSelectElement)) ctrl.maxLength=options.max;
 if(options.pattern && ctrl instanceof HTMLInputElement) ctrl.pattern=options.pattern;
 const update=()=>{
  const previous=String(obj[key]??'');
  obj[key]=(ctrl instanceof HTMLInputElement && options.check ? ctrl.checked : ctrl.value) as T[K];
  if(key==='id'&&options.questionTarget&&previous!==''&&previous!==String(obj[key]))draft?.questions.forEach(question=>{if(question.targetType===options.questionTarget&&question.targetId===previous)question.targetId=String(obj[key]);});
 };
 ctrl.addEventListener('input',update); ctrl.addEventListener('change',()=>{update();if(key==='id'&&options.questionTarget)edit();});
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
 const screenStatus=el('select') as HTMLSelectElement;
 for(const value of statuses)screenStatus.append(el('option',{value},statusLabels[value]));
 screenStatus.value=draft.status;
 screenStatus.addEventListener('change',()=>{if(draft)draft.status=screenStatus.value as SpecStatus;});
 const statusControl=el('label',{},'仕様の状態',screenStatus);
 const base=card('基本情報',[el('div',{class:'two'},idLabel,input('画面名',draft,'title',{required:true,max:120})),el('div',{class:'two'},input('カテゴリ',draft,'category',{max:80}),statusControl),input('画面の説明',draft,'description',{rows:3,max:3000})],'wide');
 const img=card('参考画像',[input('画像の相対パス（任意）',image,'path',{placeholder:'assets/refund.png',max:260}),input('画像の説明（代替テキスト）',image,'alt',{max:240}),el('p',{class:'quiet'},'screen-specs/assets/ に先に画像を置いてください。PNG・JPEG・WebP・GIF対応。')],'wide');
 const groups=<K extends 'fields' | 'behaviors'>(kind: K, noun: string, make: () => Screen[K][number], renderRow: (row: Screen[K][number]) => Child)=>card(noun,[
  ...currentDraft[kind].map((row,index)=>el('fieldset',{'data-kind':kind},el('legend',{},noun+' '+(index+1)),renderRow(row),action('この行を削除','secondary danger',()=>{
   const targetType=kind==='fields'?'field':'behavior';
   const referenced=currentDraft.questions.filter(question=>question.targetType===targetType&&question.targetId===(row as Field|Behavior).id);
   if(referenced.length){referenced.forEach(question=>{question.targetType='screen';question.targetId='';});status(referenced.length+'件の未決事項を画面全体の対象に変更しました。');}
   currentDraft[kind].splice(index,1);edit();
  }))),
  action('＋ '+noun+'を追加','secondary',()=>{(currentDraft[kind] as (Field | Behavior)[]).push(make());edit();const rows=editor.querySelectorAll('fieldset[data-kind='+kind+']');rows[rows.length-1]?.querySelector('input')?.focus();})
 ],'wide');
 const decisionEditor=(record: Field|Behavior)=>{
  const enabled=el('input',{type:'checkbox'}) as HTMLInputElement;
  enabled.checked=record.decision!==null;
  const panel=el('div',{class:'decision-fields'});
  const fill=()=>{
   panel.replaceChildren();
   if(!record.decision){panel.hidden=true;return;}
   const decision=record.decision;
   const rejected=el('textarea',{rows:2,placeholder:'1行に1案ずつ入力'}) as HTMLTextAreaElement;
   rejected.value=decision.rejectedOptions.join('\n');
   rejected.addEventListener('input',()=>{decision.rejectedOptions=rejected.value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);});
   const references=el('textarea',{rows:2,placeholder:'1行に1つずつURLを入力'}) as HTMLTextAreaElement;
   references.value=decision.references.join('\n');
   references.addEventListener('input',()=>{decision.references=references.value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);});
   panel.append(input('決定日',decision,'decidedAt',{date:true,required:true}),input('採用理由',decision,'rationale',{rows:2,required:true,max:2000}),el('label',{},'却下案（任意）',rejected),el('label',{},'根拠リンク（任意・http/https）',references));
   panel.hidden=false;
  };
  enabled.addEventListener('change',()=>{record.decision=enabled.checked?{decidedAt:'',rationale:'',rejectedOptions:[],references:[]}:null;fill();});
  fill();
  return el('div',{class:'decision-editor'},el('label',{class:'check'},enabled,'採用理由と意思決定を記録'),panel);
 };
 const questionRows=currentDraft.questions.map((question,index)=>{
  const targetType=el('select') as HTMLSelectElement;
  for(const value of questionTargets)targetType.append(el('option',{value},questionTargetLabels[value]));
  targetType.value=question.targetType;
  targetType.addEventListener('change',()=>{question.targetType=targetType.value as QuestionTargetType;question.targetId='';edit();});
  const targetId=el('select') as HTMLSelectElement;
  if(question.targetType==='screen')targetId.append(el('option',{value:''},'画面全体'));
  else if(question.targetType==='field'){
   targetId.append(el('option',{value:''},'対象を選択'));
   for(const field of currentDraft.fields)targetId.append(el('option',{value:field.id},field.label+' · '+field.id));
  } else {
   targetId.append(el('option',{value:''},'対象を選択'));
   for(const behavior of currentDraft.behaviors)targetId.append(el('option',{value:behavior.id},behavior.title+' · '+behavior.id));
  }
  targetId.value=question.targetId;
  targetId.addEventListener('change',()=>{question.targetId=targetId.value;});
  const choices=el('textarea',{rows:3,placeholder:'1行に1つずつ入力'}) as HTMLTextAreaElement;
  choices.value=question.options.join('\n');
  choices.addEventListener('input',()=>{question.options=choices.value.split(/\r?\n/).map(option=>option.trim()).filter(Boolean);});
  const answered=el('input',{type:'checkbox'}) as HTMLInputElement;
  answered.checked=question.answer!==null;
  const answer=el('textarea',{rows:2}) as HTMLTextAreaElement;
  answer.value=question.answer??'';answer.required=answered.checked;
  answer.addEventListener('input',()=>{question.answer=answer.value;});
  const answerLabel=el('label',{},'回答',answer);answerLabel.hidden=!answered.checked;
  answered.addEventListener('change',()=>{if(answered.checked){question.answer=answer.value;answer.required=true;answerLabel.hidden=false;}else{question.answer=null;answer.required=false;answerLabel.hidden=true;}});
  return el('fieldset',{'data-kind':'questions'},el('legend',{},'未決事項 '+(index+1)),
   input('未決事項ID',question,'id',slug),input('質問',question,'question',{rows:2,required:true,max:500}),
   el('div',{class:'two'},el('label',{},'対象の種類',targetType),el('label',{},'対象',targetId)),
   el('label',{},'選択肢（任意）',choices),el('label',{class:'check'},answered,'回答済み'),answerLabel,
   action('この未決事項を削除','secondary danger',()=>{currentDraft.questions.splice(index,1);edit();}));
 });
 const questionsCard=card('未決事項',[
  ...questionRows,
  action('＋ 未決事項を追加','secondary',()=>{currentDraft.questions.push({id:'',targetType:'screen',targetId:'',question:'',options:[],answer:null});edit();})
 ],'wide');
 form.append(
  base,img,
  groups('fields','項目',()=>({id:'',label:'',type:'text',required:false,rules:'',decision:null}), f=>[
   el('div',{class:'two'},input('項目ID',f,'id',{...slug,questionTarget:'field'}),input('項目名',f,'label',{required:true,max:100})),
   el('div',{class:'two'},input('種類',f,'type',{choices:fields}),input('必須',f,'required',{check:true})),input('入力・表示ルール',f,'rules',{rows:2,max:2000}),decisionEditor(f)]),
  groups('behaviors','動き',()=>({id:'',title:'',given:'',when:'',then:'',decision:null}),b=>[
   el('div',{class:'two'},input('動きのID',b,'id',{...slug,questionTarget:'behavior'}),input('見出し',b,'title',{required:true,max:120})),
   input('前提（任意）',b,'given',{rows:2,max:1500}),input('操作・条件',b,'when',{rows:2,max:1500,required:true}),input('期待する結果',b,'then',{rows:2,max:1500,required:true}),decisionEditor(b)]),
  questionsCard,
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
 if(editing){edit();return;}
 const s=state?.data?.screens.find(x=>x.id===selected);
 if(s)show(s);else editor.replaceChildren(el('div',{class:'card empty'},el('h1',{tabindex:'-1'},'画面仕様を追加しましょう'),el('p',{class:'quiet'},'画像だけでも登録できます。項目・動きのルールはあとから追加できます。'),action('＋ 画面を作成','primary',()=>begin(null))));
}
query.addEventListener('input',renderList);
statusFilter.addEventListener('change',renderList);
questionFilter.addEventListener('change',renderList);
by('add-screen').addEventListener('click',()=>begin(null));
(async()=>{try{
 const r=await fetch('/api/specs');const data=await r.json();
 if(!r.ok)throw Error(data.error||'仕様書を読み込めません。');
 state=data;selected=data.data.screens[0]?.id;editor.setAttribute('aria-busy','false');render();
}catch(err){editor.setAttribute('aria-busy','false');editor.replaceChildren();status(err instanceof Error ? err.message : '処理に失敗しました。',true);}})();

window.addEventListener('beforeunload', event => { if (editing) event.preventDefault(); });
