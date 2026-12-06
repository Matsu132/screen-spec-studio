import type { Behavior, Field, Screen, Specs } from './types.js';

function escape(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function imageUrl(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

function fieldRow(field: Field): string {
  return `<tr><th scope="row">${escape(field.label)}</th><td>${escape(field.type)}</td><td>${field.required ? '必須' : '任意'}</td><td>${escape(field.rules) || '—'}</td></tr>`;
}

function behavior(behavior: Behavior): string {
  return `<section class="behavior"><h3>${escape(behavior.title)}</h3><dl><dt>動きID</dt><dd><code>${escape(behavior.id)}</code></dd><dt>前提</dt><dd>${escape(behavior.given) || '—'}</dd><dt>操作・条件</dt><dd>${escape(behavior.when)}</dd><dt>期待する結果</dt><dd>${escape(behavior.then)}</dd></dl></section>`;
}

function screen(screen: Screen): string {
  const image=screen.image ? `<figure><img src="${escape(imageUrl(screen.image.path))}" alt="${escape(screen.image.alt)}"><figcaption>${escape(screen.image.path)}</figcaption></figure>` : '';
  const fields=screen.fields.length
    ? `<div class="table-wrap"><table><thead><tr><th scope="col">項目名</th><th scope="col">種類</th><th scope="col">必須</th><th scope="col">入力・表示ルール</th></tr></thead><tbody>${screen.fields.map(fieldRow).join('')}</tbody></table></div>`
    : '<p class="muted">項目は未定義です。</p>';
  const behaviors=screen.behaviors.length ? screen.behaviors.map(behavior).join('') : '<p class="muted">動きは未定義です。</p>';
  return `<article><header><p class="eyebrow">${escape(screen.category) || '未分類'} · <code>${escape(screen.id)}</code></p><h2>${escape(screen.title)}</h2><p>${escape(screen.description) || '—'}</p></header>${image}<section><h3>項目</h3>${fields}</section><section><h3>動き</h3>${behaviors}</section></article>`;
}

export function formatHtml(specs: Specs): string {
  const sections=specs.screens.length ? specs.screens.map(screen).join('\n') : '<p class="muted">画面仕様はありません。</p>';
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>画面仕様書</title>
<style>
:root{color-scheme:light;--ink:#17243b;--muted:#53627a;--line:#dce4ee;--brand:#165c55;--paper:#f3f6fa;--surface:#fff}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 system-ui,-apple-system,"Noto Sans JP",sans-serif}.page{max-width:1100px;margin:auto;padding:clamp(1rem,4vw,3rem)}h1{margin:0 0 1rem;font-size:clamp(1.7rem,4vw,2.4rem)}article{margin:1rem 0;padding:clamp(1rem,3vw,2rem);background:var(--surface);border:1px solid var(--line);border-radius:1rem}article>header{margin-bottom:1.5rem}h2{margin:.15rem 0;font-size:1.5rem;overflow-wrap:anywhere}h3{margin:1.5rem 0 .65rem;font-size:1.05rem}.eyebrow,.muted,figcaption{color:var(--muted);font-size:.9rem}code{overflow-wrap:anywhere}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;text-align:left}th,td{padding:.65rem;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}thead th{background:#e7f4f1}figure{margin:1rem 0}img{display:block;max-width:100%;height:auto;border:1px solid var(--line);border-radius:.75rem}figcaption{margin-top:.4rem;overflow-wrap:anywhere}.behavior{border-top:1px solid var(--line);padding-top:.75rem}.behavior h3{margin:.25rem 0}.behavior dl{display:grid;grid-template-columns:minmax(7rem,auto) 1fr;gap:.2rem .75rem}.behavior dt{color:var(--muted);font-weight:650}.behavior dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}@media(max-width:560px){.behavior dl{grid-template-columns:1fr}.behavior dd{margin-bottom:.45rem}}
</style>
</head>
<body><main class="page"><h1>画面仕様書</h1>${sections}</main></body>
</html>
`;
}
