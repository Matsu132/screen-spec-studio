# Screen Spec Studio · 画面設計書
開発者とAIが同じ画面仕様を読める、ローカルの設計書UIです。開発依存として導入し、プロダクションのビルドには組み込みません。Node.js 26.14.0+ / npm が必要です。GitHubでソースを公開している試作です。npmレジストリには未公開です。

## 既存プロジェクトで試す
まずこのリポジトリをクローンし、そのルートで `npm ci` → `npm pack` を実行します。生成された `screen-specs-local-0.1.0.tgz` を試したいプロジェクトのルートにコピーし、そこで以下を実行してください。

```sh
npm install -D --offline ./screen-specs-local-0.1.0.tgz
npx --no-install screen-specs init --demo
npx --no-install screen-specs dev
```

表示された `http://127.0.0.1:4173` をブラウザで開きます。ポート使用中なら `npx --no-install screen-specs dev --port 4180`。試作データなしで始める場合は、`init` から `--demo` を外します。停止は起動した端末で Ctrl+C です。オフラインインストールが既存依存関係のキャッシュ不足で失敗する場合は、空フォルダで `npm init -y` を実行して試せます。

## 使い方
- **画面一覧**：画面名、カテゴリ、項目名、動きの見出しから検索できます。
- **仕様ステータス**：各画面を「下書き」「レビュー待ち」「確定」に設定できます。一覧をステータスで絞り込み、確定済み仕様を区別して確認します。既存JSONに状態がない場合は下書きとして読み込みます。
- **表示・編集**：新規作成または既存画面の編集で、項目名・種類・必須・入力ルールと、動きの前提・操作・期待結果を登録します。新規IDは英小文字から始めて英数字・ハイフンで指定します。既存画面のIDは変えられません。
- **参考画像**：PNG / JPEG / WebP / GIF を `screen-specs/assets/` に配置し、例として `assets/refund.png` を指定します。画像のみの画面も登録できます。SVG、外部URL、OCR、自動ルール生成は初版の対象外です。
- **AIへの共有**：UIの「JSONを出力」または `npx --no-install screen-specs export` を使います。AIに書き換えさせる前の確認対象は `screen-specs/specs.json`。画像と構造化仕様は別々に扱い、未登録の仕様を画像から確定しません。

### エディターでの入力補完

仕様形式のJSON Schemaは `schemas/screen-specs.schema.json` にあります。tgzを導入したプロジェクトでは、`.vscode/settings.json` に次の設定を追加すると、VS Codeで `screen-specs/specs.json` の補完と基本的な形式検証を使えます。画面・項目・動きのID重複や、文字数の前後空白処理など、アプリ独自の検証は `screen-specs dev` の保存時にも確認してください。

```json
{
  "json.schemas": [
    {
      "fileMatch": ["screen-specs/specs.json"],
      "url": "./node_modules/@screen-specs/local/schemas/screen-specs.schema.json"
    }
  ]
}
```

正本は `screen-specs/specs.json` の1ファイルです。必要な画像と一緒にGitで履歴を管理できます。変更前に画面を読み込んでいない場合や、他で保存済みの変更がある場合は上書きしません。既存の `screen-specs/` がある場所で `init` は上書きせず停止します。

### リリース用ベースライン

承認・配布時点の仕様を後から開き直すには、仕様JSONをGitへコミットしてから名前付きベースラインを保存します。Gitコミットと仕様ファイルのSHA-256、仕様のコピーを `screen-specs/baselines/` に記録します。同じ名前では上書きしません。

```sh
npx --no-install screen-specs baseline save release-2026-06
npx --no-install screen-specs baseline list
npx --no-install screen-specs baseline show release-2026-06 > release-specs.json
```

`show` は保存時点の仕様JSONを標準出力へ出します。UIの差分比較で開く場合は、出力ファイルを比較元として選択できます。

## スコープ
サーバーは127.0.0.1のみで待ち受け、外部API、DB、クラウド、実行時依存を使いません。画像は1枚5 MiB、仕様書は512 KiBまで。まだテスト結果やStorybookには連携しません。「未定義」は仕様の有無を表し、実装の検証済みを意味しません。複数人同時編集の保証はありません。

このリポジトリのルートで `npm test` を実行できます。デモの返金画面と画像は架空です。実案件の仕様や画像を公開リポジトリにコミットしないでください。ライセンスは [MIT](LICENSE) です。

## 開発

Node.js 26.14.0、TypeScript 7.0.2（確認時のlatest安定版）を使用します。Node.jsのバージョンは `.nvmrc` / `.node-version`、開発依存は `package-lock.json` に固定しています。

```sh
npm ci
npm run typecheck
npm test
npm pack
```

`src/*.ts` と `ui/app.ts` を `dist/` にコンパイルし、HTML・CSS・テンプレートもコピーします。配布物はコンパイル済みのため、利用先でTypeScriptのインストールは不要です。`npm pack --ignore-scripts` を使う場合は事前に `npm run build` が必要です。

Codexのサブエージェント設定は `.codex/config.toml` と `.codex/agents/`、作業指示は [AGENTS.md](AGENTS.md)、UI UX Pro MaxによるUI方針は [docs/ui-design.md](docs/ui-design.md) を参照してください。全サブエージェントのモデルは `gpt-6.2-sol`、推論は `high` に揃えています。プロジェクト設定が読み込まれる信頼済みの環境で、新しいCodexセッションから適用してください。

`.agents/skills/` にはUI UX Pro Max（検索スクリプト・データ・MITライセンス付き）と、このライブラリ専用のベストプラクティススキルを同梱しています。利用先へのnpm配布物には含めません。

## 利用先のAI向けスキル

[skills/screen-spec-studio/SKILL.md](skills/screen-spec-studio/SKILL.md) に、導入、画面仕様に沿った実装、JSON形式、更新、画像登録、競合対応をまとめています。この利用者向けスキルはnpmパッケージにも含みます。

Codexで自動検出させるには、利用先プロジェクトのルートで以下を実行し、AIセッションを開き直してください。既存の同名スキルがある場合は差分を確認してから更新します。

```sh
mkdir -p .agents/skills/screen-spec-studio-usage
cp -i node_modules/@screen-specs/local/skills/screen-spec-studio/SKILL.md .agents/skills/screen-spec-studio-usage/SKILL.md
```

他のAI開発ツールでもこのSKILL.mdを読み込めます。自動検出の配置先は各ツールの手順に従ってください。
