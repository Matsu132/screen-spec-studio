# UIの設計方針

[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) の `ui-ux-pro-max/SKILL.md` に従い、`internal developer documentation tool --design-system --density 7` を検索しました。

開発者向けのApp Shell（サイドバー・検索・詳細パネル）、ダークな背景とグリーンのアクション色を採用しています。主なトークンは背景 `#0f172a`、カード `#1b2336`、文字 `#f8fafc`、補助文字 `#b4c0d3`、アクション `#22c55e` です。CSS変数で管理します。

検索結果の外部フォントはローカル専用・外部通信なしの要件に合わせて採用せず、OS標準の日本語フォントを使います。マークはSVG、操作領域は44px以上、キーボードフォーカスは明示し、動きを減らす設定にも対応します。幅640px以下では画面一覧を上部に配置します。
