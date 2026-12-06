import type { Field, Screen, Specs } from './types.js';

const columns = ['screen_id','screen_title','category','description','field_id','field_label','field_type','required','rules'] as const;
type Column = typeof columns[number];
const formulaPrefix = /^[\s\u0000-\u001f]*[=+\-@]/;

function quote(value: string): string {
  const safe=value.startsWith("'")||formulaPrefix.test(value)?"'"+value:value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"','""')}"` : safe;
}

function restoreSpreadsheetText(value: string): string {
  if(value.startsWith("''"))return value.slice(1);
  if(value.startsWith("'")&&formulaPrefix.test(value.slice(1)))return value.slice(1);
  return value;
}

export function formatCsv(specs: Specs): string {
  const rows: string[][] = [Array.from(columns)];
  for (const screen of specs.screens) {
    const fields: (Field | null)[] = screen.fields.length ? screen.fields : [null];
    for (const field of fields) rows.push([
      screen.id, screen.title, screen.category, screen.description,
      field?.id ?? '', field?.label ?? '', field?.type ?? '', field ? String(field.required) : '', field?.rules ?? '',
    ]);
  }
  return rows.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}

function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], value = '', quoted = false, afterQuote = false;
  for (let i=0; i<text.length; i++) {
    const c=text[i];
    if (quoted) {
      if (c==='"' && text[i+1]==='"') { value+='"'; i++; }
      else if (c==='"') {quoted=false;afterQuote=true;}
      else value+=c;
    } else if (afterQuote) {
      if(c===','){row.push(value);value='';afterQuote=false;}
      else if(c==='\n'||c==='\r'){
        if(c==='\r'&&text[i+1]==='\n')i++;
        row.push(value);value='';afterQuote=false;
        if(row.some(cell=>cell!==''))rows.push(row);
        row=[];
      } else throw new Error('CSVの閉じ引用符の後に余分な文字があります。');
    } else if (c==='"') {
      if (value) throw new Error('CSVの引用符の位置が不正です。');
      quoted=true;
    } else if (c===',') { row.push(value); value=''; }
    else if (c==='\n' || c==='\r') {
      if (c==='\r' && text[i+1]==='\n') i++;
      row.push(value); value='';
      if (row.some(cell=>cell!=='')) rows.push(row);
      row=[];
    } else value+=c;
  }
  if (quoted) throw new Error('CSVの引用符が閉じられていません。');
  if (value || row.length) { row.push(value); if(row.some(cell=>cell!=='')) rows.push(row); }
  return rows;
}

export function importCsv(text: string, original: Specs): { data: Specs; screens: number; fields: number } {
  if (text.startsWith('\uFEFF')) text=text.slice(1);
  const rows=parseRows(text);
  if (!rows.length || rows[0].length!==columns.length || rows[0].some((v,i)=>v!==columns[i])) throw new Error(`CSVの先頭行は次の列名にしてください: ${columns.join(',')}`);
  const imported = new Map<string,{screen: Omit<Screen,'image'|'fields'|'behaviors'>; fields: Map<string,Field>}>();
  for (const [index, values] of rows.slice(1).entries()) {
    if (values.length!==columns.length) throw new Error(`${index+2}行目の列数が一致しません。`);
    const record=Object.fromEntries(columns.map((name,i)=>[name,restoreSpreadsheetText(values[i])])) as Record<Column,string>;
    const {screen_id,screen_title,category,description,field_id,field_label,field_type,required,rules}=record;
    if (!screen_id || !screen_title) throw new Error(`${index+2}行目に画面IDまたは画面名がありません。`);
    let group=imported.get(screen_id);
    if (!group) { group={screen:{id:screen_id,title:screen_title,category,description},fields:new Map()}; imported.set(screen_id,group); }
    else if (group.screen.title!==screen_title || group.screen.category!==category || group.screen.description!==description) throw new Error(`${index+2}行目で画面情報が同じIDの他の行と一致しません。`);
    if (!field_id && !field_label && !field_type && !required && !rules) continue;
    if (!field_id || !field_label || !field_type || !['true','false'].includes(required)) throw new Error(`${index+2}行目の項目ID・名前・種類・必須（true/false）を確認してください。`);
    if (group.fields.has(field_id)) throw new Error(`${index+2}行目の項目IDがCSV内で重複しています。`);
    group.fields.set(field_id,{id:field_id,label:field_label,type:field_type as Field['type'],required:required==='true',rules});
  }

  const screens=new Map(original.screens.map(s=>[s.id,s]));
  for (const group of imported.values()) {
    const existing=screens.get(group.screen.id);
    if (existing) {
      const fields=new Map(existing.fields.map(f=>[f.id,f]));
      for (const field of group.fields.values()) fields.set(field.id,field);
      screens.set(existing.id,{...existing,title:group.screen.title,category:group.screen.category,description:group.screen.description,fields:[...fields.values()]});
    } else screens.set(group.screen.id,{...group.screen,image:null,fields:[...group.fields.values()],behaviors:[]});
  }
  return {data:{version:1,screens:[...screens.values()]},screens:imported.size,fields:[...imported.values()].reduce((n,g)=>n+g.fields.size,0)};
}
