# Screen Spec Studio の作業ガイド

このプロジェクトは、画面仕様を人とAIで共有するローカル開発ツールです。会話と作業報告は日本語を基本とします。

## 同梱スキル

- 利用先のAI向け手順は [skills/screen-spec-studio/SKILL.md](skills/screen-spec-studio/SKILL.md) です。CLI・データ形式を変更したらこのスキルも更新し、npm配布に含まれることを確認してください。

- ライブラリの実装・レビューでは [.agents/skills/screen-spec-studio/SKILL.md](.agents/skills/screen-spec-studio/SKILL.md) を使用してください。
- UI変更では [.agents/skills/ui-ux-pro-max/SKILL.md](.agents/skills/ui-ux-pro-max/SKILL.md) を使用してください。検索用スクリプトとデータも同梱しています。

## 実装と検証

- Node.js は `.node-version` / `.nvmrc`、TypeScript は `package.json` とロックファイルのバージョンを使用します。更新時は公開済みの最新安定版を確認し、preview・beta・RCを選びません。
- `npm ci` で開発依存を導入し、`npm run typecheck`、`npm test` を実行してください。配布を変更した場合は `npm pack` した成果物でもCLIを確認してください。
- `src/` はCLI・HTTPサーバー・保存処理と共有型、`ui/` はブラウザーUI、`test/` はNode.jsの統合テストです。
- TypeScriptのstrictを維持し、外部入力はunknownから検証してください。anyや型検査の無効化でエラーを回避しないでください。
- `dist/` は生成物です。ソースを変更して `npm run build` で生成し、直接編集・コミットしないでください。
- 実行時依存なしを維持し、開発用のコンパイラと型定義を実行時に要求しないでください。

## 仕様と安全性

- 正本は利用先プロジェクトの `screen-specs/specs.json` です。既存データを上書きする初期化や、revisionによる競合検出の削除をしないでください。
- サーバーは127.0.0.1に限定してください。Host・Origin・編集トークン、ファイルサイズ上限、シンボリックリンクと画像パスの検証を維持してください。
- API・DB・外部フォント等への実行時ネットワークアクセスを追加しないでください。
- 実案件の仕様、画像、認証情報をコミットしないでください。

## UI

- UIを変更するときは [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) の `SKILL.md` を読み、該当する検索を実行してください。リポジトリ同梱の `.agents/skills/ui-ux-pro-max/` を使用してください。
- 採用した方針は `docs/ui-design.md` を参照してください。検索結果は製品の目的に合わせて適用します。
- 日本語のラベル、キーボード操作、見えるフォーカス、44px以上のタッチ領域、十分なコントラスト、reduced-motionを維持してください。
- UI変更は小さい画面とデスクトップで確認し、検索・表示・新規作成・編集・保存・JSON出力を確認してください。

## サブエージェント

- `.codex/config.toml` と `.codex/agents/*.toml` に従い、すべてのサブエージェントは `gpt-6.2-sol`、reasoning effortは `high` を使用してください。起動引数で別のモデル・effortへ変更しないでください。
- 未登録の役割を追加する場合も同じモデル・effortを明記してください。既定値だけでなく役割別設定も揃えてください。
- 委任する場合は担当範囲と期待する成果物を明確にし、同じファイルの同時編集を避けてください。
- この設定はサブエージェントのためのものです。親エージェントのモデル選択は変更しません。
