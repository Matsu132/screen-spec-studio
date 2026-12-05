#!/usr/bin/env node
import { errorCode, errorMessage } from './types.js';
import { formatHtml } from './html.js';
import { fileURLToPath } from 'node:url';
import { init, readSpecs } from './storage.js';
import { start } from './server.js';

const help='Usage: screen-specs init [--demo] | dev [--port PORT] | export [--format html]';
try {
  const [cmd,...args]=process.argv.slice(2);
  if(!cmd || ((cmd==='--help'||cmd==='-h') && !args.length)) console.log(help);
  else if(cmd==='init'&&(args.length===0||(args.length===1&&args[0]==='--demo'))){
    await init(process.cwd(),args.length===1,fileURLToPath(new URL('../templates/',import.meta.url)));
    console.log('screen-specs/specs.json を作成しました。screen-specs dev で開きます。');
  } else if (cmd==='export'&&(args.length===0||(args.length===2&&args[0]==='--format'&&args[1]==='html'))) {
    const specs=(await readSpecs(process.cwd())).data;
    console.log(args.length ? formatHtml(specs) : JSON.stringify(specs,null,2));
  } else if(cmd==='dev'&&(args.length===0 || (args.length===2&&args[0]==='--port'&&/^\d{1,5}$/.test(args[1])&&Number(args[1])<=65535))){
    const {origin}=await start(process.cwd(),{port:args.length?Number(args[1]):4173});
    console.log('Screen Specs: '+origin);
  } else { console.error(help); process.exitCode=2; }
} catch (e) {
  console.error(errorCode(e)==='EADDRINUSE'?'ポートが使用中です。別の --port を指定してください。':errorMessage(e));
  process.exitCode=1;
}
