#!/usr/bin/env node
import { errorCode, errorMessage } from './types.js';
import { fileURLToPath } from 'node:url';
import { init, readSpecs, writeSpecs, bounded } from './storage.js';
import { formatCsv, importCsv } from './csv.js';
import { start } from './server.js';

const help='Usage: screen-specs init [--demo] | dev [--port PORT] | export [--format csv] | import --format csv FILE';
try {
  const [cmd,...args]=process.argv.slice(2);
  if(!cmd || ((cmd==='--help'||cmd==='-h') && !args.length)) console.log(help);
  else if(cmd==='init'&&(args.length===0||(args.length===1&&args[0]==='--demo'))){
    await init(process.cwd(),args.length===1,fileURLToPath(new URL('../templates/',import.meta.url)));
    console.log('screen-specs/specs.json を作成しました。screen-specs dev で開きます。');
  } else if (cmd==='export'&&(args.length===0||(args.length===2&&args[0]==='--format'&&args[1]==='csv'))) {
    const specs=(await readSpecs(process.cwd())).data;
    console.log(args.length ? formatCsv(specs) : JSON.stringify(specs,null,2));
  } else if (cmd==='import'&&args.length===3&&args[0]==='--format'&&args[1]==='csv') {
    const current=await readSpecs(process.cwd());
    const bytes=await bounded(args[2],512*1024);
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    const result=importCsv(text,current.data);
    await writeSpecs(process.cwd(),result.data,current.revision);
    console.log(`CSVを取り込みました（画面 ${result.screens} 件、項目 ${result.fields} 件）。`);
  } else if(cmd==='dev'&&(args.length===0 || (args.length===2&&args[0]==='--port'&&/^\d{1,5}$/.test(args[1])&&Number(args[1])<=65535))){
    const {origin}=await start(process.cwd(),{port:args.length?Number(args[1]):4173});
    console.log('Screen Specs: '+origin);
  } else { console.error(help); process.exitCode=2; }
} catch (e) {
  console.error(errorCode(e)==='EADDRINUSE'?'ポートが使用中です。別の --port を指定してください。':errorMessage(e));
  process.exitCode=1;
}
