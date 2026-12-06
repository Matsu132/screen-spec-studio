import type { Behavior, Field, Screen, Specs } from './types.js';

function text(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\\', '\\\\')
    .replaceAll('!', '\\!')
    .replaceAll('|', '\\|')
    .replace(/[\r\n]+/g, ' / ');
}

function cell(value: string): string {
  return text(value) || '—';
}

function imagePath(path: string): string {
  return path.split('/').map(part=>encodeURIComponent(part).replaceAll('(','%28').replaceAll(')','%29')).join('/');
}

function imageAlt(value: string): string {
  return text(value).replaceAll('[','\\[').replaceAll(']','\\]');
}

function fieldRow(field: Field): string {
  return `| ${cell(field.label)} | ${field.type} | ${field.required ? 'はい' : 'いいえ'} | ${cell(field.rules)} |`;
}

function behaviorSection(behavior: Behavior): string[] {
  return [
    `### ${text(behavior.title)}`,
    '',
    `- 動きID: \`${behavior.id}\``,
    `- 前提: ${cell(behavior.given)}`,
    `- 操作・条件: ${cell(behavior.when)}`,
    `- 期待する結果: ${cell(behavior.then)}`,
  ];
}

function screenSection(screen: Screen): string[] {
  const lines = [
    `## ${text(screen.title)}`,
    '',
    `- 画面ID: \`${screen.id}\``,
    `- カテゴリ: ${cell(screen.category)}`,
    `- 説明: ${cell(screen.description)}`,
  ];

  if (screen.image) {
    lines.push(`- 参考画像: ![${imageAlt(screen.image.alt)}](${imagePath(screen.image.path)})`);
  }

  lines.push('', '### 項目', '');
  if (screen.fields.length) {
    lines.push('| 項目名 | 種類 | 必須 | 入力・表示ルール |', '| --- | --- | --- | --- |');
    lines.push(...screen.fields.map(fieldRow));
  } else {
    lines.push('項目は未定義です。');
  }

  lines.push('', '### 動き', '');
  if (screen.behaviors.length) {
    for (const behavior of screen.behaviors) {
      lines.push(...behaviorSection(behavior), '');
    }
    lines.pop();
  } else {
    lines.push('動きは未定義です。');
  }

  return lines;
}

export function formatMarkdown(specs: Specs): string {
  const lines = ['# 画面仕様書', ''];
  for (const screen of specs.screens) {
    lines.push(...screenSection(screen), '');
  }
  return lines.join('\n').trimEnd() + '\n';
}
