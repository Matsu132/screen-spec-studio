#!/usr/bin/env node
import { errorCode, errorMessage } from './types.js';
import { fileURLToPath } from 'node:url';
import { init, readSpecs } from './storage.js';
import { start } from './server.js';
import { listBaselines, saveBaseline, showBaseline } from './baseline.js';

const help='Usage: screen-specs init [--demo] | dev [--port PORT] | export | baseline save <name> | baseline list | baseline show <name>';
try {
  const [cmd,...args]=process.argv.slice(2);
  if(!cmd || ((cmd==='--help'||cmd==='-h') && !args.length)) console.log(help);
  else if(cmd==='init'&&(args.length===0||(args.length===1&&args[0]==='--demo'))){
    await init(process.cwd(),args.length===1,fileURLToPath(new URL('../templates/',import.meta.url)));
    console.log('screen-specs/specs.json を作成しました。screen-specs dev で開きます。');
  } else if (cmd==='export'&&!args.length) {
    console.log(JSON.stringify((await readSpecs(process.cwd())).data,null,2));
  } else if(cmd==='baseline'&&args[0]==='save'&&args.length===2){
    const baseline=await saveBaseline(process.cwd(),args[1]);
    console.log('ベースライン '+baseline.name+' を保存しました。Git '+baseline.commit.slice(0,12)+' / spec '+baseline.specHash.slice(0,12));
  } else if(cmd==='baseline'&&args.length===1&&args[0]==='list'){
    const baselines=await listBaselines(process.cwd());
    console.log(baselines.length?baselines.map(item=>`${item.name}\t${item.commit}\t${item.specHash}\t${item.createdAt}`).join('\n'):'ベースラインはありません。');
  } else if(cmd==='baseline'&&args[0]==='show'&&args.length===2){
    console.log(JSON.stringify(await showBaseline(process.cwd(),args[1]),null,2));
  } else if(cmd==='dev'&&(args.length===0 || (args.length===2&&args[0]==='--port'&&/^\d{1,5}$/.test(args[1])&&Number(args[1])<=65535))){
    const {origin}=await start(process.cwd(),{port:args.length?Number(args[1]):4173});
    console.log('Screen Specs: '+origin);
  } else { console.error(help); process.exitCode=2; }
} catch (e) {
  console.error(errorCode(e)==='EADDRINUSE'?'ポートが使用中です。別の --port を指定してください。':errorMessage(e));
  process.exitCode=1;
}
