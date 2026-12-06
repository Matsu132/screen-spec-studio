---
name: screen-spec-studio
description: Screen Spec Studioの仕様データ、CLI、ローカルHTTP、保存処理、ビルド・配布を変更するときのベストプラクティス。外部入力の型検証と既存データ保護を維持する。
---

# Screen Spec Studio Best Practices

このライブラリの実装・レビュー・不具合修正時に使います。UIの見た目や操作を変更する場合は、隣の `ui-ux-pro-max/SKILL.md` も使用してください。

## 最初に確認するもの

1. ルートの `AGENTS.md`、`package.json`、`.node-version`、`tsconfig.json` を読む。
2. `src/types.ts` で共有するデータ形状を確認する。データ形式を変える場合は `templates/demo.json`、検証処理、UI、互換性への影響を追う。
3. 該当する `src/storage.ts`、`src/server.ts`、`src/cli.ts`、`ui/app.ts` と `test/local.test.mjs` を読む。

## TypeScriptと外部入力

- strictを維持する。公開APIとデータモデルを明示し、API・ファイル由来の値はunknownから検証する。
- Specsのversionは1。ID、件数、文字数、項目の種類、requiredのboolean、ID重複をstorageのvalidateで検証し、余分なキーを正規化で落とす。
- 型アサーションだけで受信JSONを検証済みとみなさない。型変更は実際のランタイム検証と合わせる。
- DOM生成はtextContent・appendと属性設定を使い、ユーザー入力をinnerHTMLで挿入しない。
- Nodeとブラウザーの共有モデルはtype-only importを使う。ブラウザーへNodeのランタイム依存を持ち込まない。

## 保存とファイルアクセス

- 正本は `screen-specs/specs.json`。初期化で既存フォルダを上書きしない。
- 編集は読み込み時のrevisionを送り、保存直前に再確認する。HTTP 409時は下書きを維持し、再読み込みで黙って破棄しない。
- 一時ファイルへ排他的に書き、renameで置換し、失敗時は一時ファイルを片付ける。プロセス内の保存キューを維持する。
- 仕様書は512 KiB、画像は5 MiB。読み込み中の増大にも上限を適用する。
- 承認・配布時点の仕様は `baseline save <name>` で固定する。`screen-specs/specs.json` をGitへコミット済みにし、ベースラインは `screen-specs/baselines/` に排他的に保存する。`baseline list` はコミット・仕様ハッシュを示し、`baseline show <name>` は保存データをJSONで出力する。
- assets配下のPNG/JPEG/WebP/GIFのみ。外部URL、SVG、パストラバーサル、シンボリックリンク、通常ファイル以外を許可しない。
- 画像に描かれた内容から未登録の仕様を確定しない。参考画像と構造化仕様を区別する。

## ローカルHTTPとエラー

- 127.0.0.1だけで待ち受ける。プレビュー都合で0.0.0.0に緩和しない。
- HostとURLのoriginを検証する。PUTではOrigin、セッショントークン、Content-Typeをすべて確認する。
- CSP、nosniff、no-store、Referrer-Policyを維持する。依存ライブラリ・外部フォント等の実行時通信を増やさない。
- 検証エラー400、権限403、未検出404、競合409、サイズ超過413を保ち、内部例外のスタックや機密パスをレスポンスに出さない。

## UIと編集状態

- 検索対象は画面名、ID、カテゴリ、説明、項目名、動きの見出し。
- 編集中の画面IDは変更させない。新規IDは英小文字から始まる英小文字・数字・ハイフン。
- 保存の二重送信を防ぎ、保存中を伝える。失敗時に入力を保持し、画面移動やタブ離脱で未保存変更を守る。
- ラベル、フォーカス移動、読み込み・保存状態、空状態、画像エラーを扱う。色だけで状態を示さない。

## 検証と配布

1. `npm ci` でロックファイル通りに依存を用意する。
2. `npm run typecheck` と `npm test` を実行する。Nodeの子プロセスとloopback HTTPが動作する環境が必要。
3. UIを変更したら、新規作成・編集・保存・再読み込み・検索・JSON出力をブラウザーで確認し、375px・タブレット・デスクトップで横スクロールがないか確認する。
4. 配布経路を変更したら `npm pack` して、別の空プロジェクトへtgzを開発依存としてインストールし、init --demo、export、devを確認する。
5. distを手編集せず、prepackで生成する。実行時にTypeScriptや実装用スキルの導入を要求しない。

Node.jsとTypeScriptの更新は公開レジストリのlatest安定版を確認し、ベータやRCを混ぜず、Nodeのバージョンファイル・engines・型定義・ロックファイル・READMEを同期して同じNodeで検証してください。
