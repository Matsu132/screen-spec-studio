---
name: screen-spec-studio-usage
description: Screen Spec Studio（@screen-specs/local）を使うプロジェクトで、AIが画面仕様を読み取り、UIや機能の実装、仕様の追加・更新、参考画像の登録を行うときに使用する。screen-specs/specs.jsonが存在する場合や、画面設計書に沿った開発を依頼された場合にも使用する。
---

# Screen Spec Studioを使ったAI開発

このスキルはライブラリの利用先プロジェクト向けです。ライブラリ自体の改修ではリポジトリの `.agents/skills/screen-spec-studio/SKILL.md` も参照してください。

## 画面仕様を使って開発する

1. 利用先の `AGENTS.md` と実装ガイドを読む。プロジェクトの既存フレームワーク、テスト、UI規約に従う。
2. プロジェクトルートの `screen-specs/specs.json` を読み、versionが1であることを確認する。既存ファイルがある場合はinitしない。
3. 画面ID・タイトル・カテゴリから対象を選び、description、fields、behaviors、imageを確認する。該当する画面が複数ある場合は対象を確認する。
4. 画面項目のtype・required・rulesと、動きのgiven・when・thenを、実装とテストで確認すべき条件として整理する。明記されていない挙動は仮定として区別し、仕様を勝手に確定しない。
5. 参考画像がある場合は `screen-specs/` からの相対パスで開く。画像だけで必須条件、検証ルール、権限、API仕様を確定しない。
6. 関連する既存実装を調べ、仕様に合わせて変更する。仕様の存在は実装済み・テスト済みを意味しないため、実コードとテストで確認する。
7. 実装後は対象のgiven/when/thenと入力ルールを確認し、実行したテストと未確認点を報告する。UIの「未定義」を「検証済み」と読み替えない。

## 導入と起動

Node.js 26.14.0以上が必要です。開発用のツールであり、実行時のアプリやプロダクションのバンドルに組み込みません。

公開npmレジストリには未公開のため、GitHubリポジトリのソースで以下を実行します。

```sh
git clone https://github.com/Matsu132/screen-spec-studio.git
cd screen-spec-studio
npm ci
npm pack
```

生成された `screen-specs-local-0.1.0.tgz` を利用先へコピーし、**利用先プロジェクトのルート**で実行します。

```sh
npm install -D ./screen-specs-local-0.1.0.tgz
npx --no-install screen-specs init --demo
npx --no-install screen-specs dev
```

- 空の仕様から始める場合は `init` の `--demo` を外す。既存の `screen-specs/` がある場合はその内容を使う。
- 既定URLは `http://127.0.0.1:4173`。使用中なら `npx --no-install screen-specs dev --port 4180`。
- 起動は必要な場合だけ行う。仕様を読むだけならJSONを直接読むか `npx --no-install screen-specs export` を使う。
- `export` はJSONを標準出力へ出す。UIの「JSONを出力」も利用できる。ローカル専用のHost・Origin検証を無効化して共有サーバーとして公開しない。
- ライブラリを更新したらインストール済みのREADMEとpackage.jsonでバージョン・必要なNode.jsを確認する。

## データ形式

`screen-specs/specs.json` が正本です。以下は画像なしの最小限の画面例です。すべてのプロパティを記載し、不要な画像はnull、項目や動きは空配列にします。

```json
{
  "version": 1,
  "screens": [
    {
      "id": "profile-edit",
      "title": "プロフィール編集",
      "category": "アカウント",
      "description": "表示名を変更する画面",
      "status": "draft",
      "questions": [],
      "image": null,
      "fields": [
        {"id": "display-name", "label": "表示名", "type": "text", "required": true, "rules": "1〜40文字", "decision": null}
      ],
      "behaviors": [
        {"id": "save-profile", "title": "表示名を保存", "given": "ログイン済み", "when": "有効な表示名を入力して保存する", "then": "更新した表示名を表示する", "decision": null}
      ]
    }
  ]
}
```

- IDは英小文字で始まり、英小文字・数字・ハイフンのみ、最大64文字。同種の配列内で重複させない。既存IDは参照を壊さないよう保持する。
- 項目typeは `text` / `number` / `select` / `boolean` / `date` / `other`。requiredはJSONのboolean。
- `status` は `draft`（下書き）/ `review`（レビュー待ち）/ `confirmed`（確定）。状態がない既存ファイルは下書きとして読み込まれる。
- `questions` は画面・項目・動きごとの未決事項。回答がnullなら未回答、文字列なら回答済み。対象IDは同じ画面内の項目または動きIDを参照する。省略された古い値は空配列。
- 項目と動きの `decision` は任意の意思決定記録です。指定する場合は決定日、採用理由、却下案、http/httpsの根拠リンクを含みます。古い仕様で省略された値はnullになります。
- 画面は最大200件、1画面あたり項目・動きは各80件。画面名120文字、カテゴリ80文字、説明3000文字。
- 項目名100文字、type32文字、rules2000文字。動きのtitle120文字、given/when/then各1500文字。when/thenは空にしない。
- imageはnull、または `{"path":"assets/profile.png","alt":"プロフィール編集画面の参考画像"}`。パスは最大260文字、altは240文字。
- 仕様書全体は512 KiB以内。未知のキーに要件を保存しない。ライブラリの正規化で除去される。

## 仕様を追加・変更する

- 人が編集する場合はUIの新規作成・編集・保存を使う。既存画面のIDはUIでは変更できない。
- AIがJSONを編集する場合はユーザーが依頼した範囲に限定し、変更直前にファイルを再読込して差分を確認する。画像や未指定要件を推測して追加しない。
- 他者やUIが同時に保存する状況では直接編集を避ける。JSONを直接書くとHTTPのrevision検査を通らないため、差分を提示して編集を調整する。複数プロセス間の同時編集保証はない。
- 無関係な画面を残し、JSON構文とデータ形式を検証する。編集後に `npx --no-install screen-specs export` が成功することを確認する。
- 仕様だけを更新した場合も実装やテストが追従していると報告しない。実装も変更する場合は対応するコードと検証を別途行う。

## 画像の登録

1. PNG / JPEG / WebP / GIFの画像を `screen-specs/assets/` に配置する（1枚5 MiBまで）。
2. 画面のimageへ `assets/ファイル名.png` とaltを設定する。外部URL・SVG・親ディレクトリ参照・シンボリックリンクは使わない。
3. UIで表示を確認する。OCRや画像からの仕様自動生成は提供しない。画像のみ、fields/behaviorsが空の下書きも有効。

## エラー対応と共有

- initで既存フォルダを検出したら中身を確認する。削除して初期化をやり直さない。
- 409（競合）は下書きを退避して最新JSONを再読込し、差分を合わせる。上書きリトライを繰り返さない。
- 400はデータ形式、413は仕様書・画像サイズ、404は初期化や画像パスを確認する。403は起動時に表示されたローカルURLから開き直す。
- `screen-specs/specs.json` と必要なassetsをGitで管理できるが、実案件の情報を公開リポジトリに追加しない。JSON・参考画像をAIや他者へ渡す前に機密情報を確認する。
- Storybook連携、テスト結果の同期、外部API、DB、クラウド保存は提供しない。
