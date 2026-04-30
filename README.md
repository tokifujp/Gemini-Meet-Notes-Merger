# Gemini-Meet-Notes-Merger
Gemini Meet Notes（`gemini-notes@google.com`）から送られてくる議事録メールを毎日1回自動収集し、1つのGoogle Docsに追記していくGoogle Apps Scriptです。

## 機能

- 毎朝7時に前日分の議事録メールを自動収集
- 本文テキスト・Google DocsリンクのどちらにもS対応
- 処理済みメールにGmailラベルを付与（二重処理防止）
- Google Docsが80%（80万文字）に達したらSlack DMで通知

## セットアップ

### 1. ScriptPropertiesの設定

GASエディタの `プロジェクトの設定` → `スクリプト プロパティ` に以下を追加：

| キー | 値 |
|---|---|
| `TARGET_DOC_ID` | まとめ先Google DocsのID（URLの `/d/` 以降） |
| `SLACK_BOT_TOKEN` | `xoxb-...` |
| `SLACK_USER_ID` | `U0XXXXXXX`（SlackのユーザーID） |

### 2. トリガーの登録

GASエディタで `setupTrigger()` を手動実行。毎朝7時に `aggregateMeetingNotes()` が自動実行されるトリガーが登録されます。

### 3. 権限の承認

初回実行時にGoogleアカウントのOAuth承認ダイアログが表示されます。「権限を確認」→ アカウント選択 → 許可してください。

必要なスコープ：
- Gmail（読み取り・ラベル操作）
- Google Docs（書き込み）
- UrlFetchApp（Slack API呼び出し）

## 過去分の一括取り込み

初回セットアップ時に過去の議事録をまとめて取り込みたい場合は `importAllPastNotes()` を手動実行してください。

> ⚠️ 件数が多い場合は数分かかります（129件で約3分が目安）。

## 設定値

`CONFIG` オブジェクトで管理しています：

```javascript
const CONFIG = {
  SENDER_EMAIL: 'gemini-notes@google.com', // 送信元メールアドレス
  PROCESSED_LABEL: 'GAS/MtgNotes/Processed', // 処理済みGmailラベル
  WARN_THRESHOLD: 0.8, // Docs文字数アラート閾値（80%）
};
```

## 関数一覧

| 関数 | 説明 |
|---|---|
| `aggregateMeetingNotes()` | メイン処理。前日分を収集してDocsに追記 |
| `importAllPastNotes()` | 過去分を一括取り込み（初回のみ手動実行） |
| `checkDocSizeAndNotify()` | Docs文字数チェック＋閾値超過時にSlack DM送信 |
| `clearDoc()` | Docsの内容を全削除（やり直し用） |
| `setupTrigger()` | 日次トリガーを登録（初回のみ手動実行） |

## Google Docsの構造

```
📅 2026/04/30
  【1】MTGタイトル
    受信: 09:00
    📄 議事録リンク: https://...
    📝 内容: ...
  ──────────────
  【2】MTGタイトル
    ...
```

## NotebookLMとの連携

このGASが1つのGoogle Docsに蓄積し続ける設計にしているのは、NotebookLMのソースとして活用するためです。

1. [NotebookLM](https://notebooklm.google.com/) でノートブックを作成
2. ソースに `TARGET_DOC_ID` のGoogle Docsを追加
3. 過去の議事録を横断して質問・検索・要約が可能になります

> 💡 Docsが1ファイルに集約されているほどNotebookLMのソース管理がシンプルになります。文字数上限（100万文字）に近づいたら新しいDocを作成し、NotebookLM側でソースを追加してください。

## 注意事項

- Google Docsの文字数上限は**100万文字**。`WARN_THRESHOLD` を超えると Slack DMで通知されます。上限に近づいたら新しいDocを作成して `TARGET_DOC_ID` を更新してください。
- GmailラベルはGWSの管理者設定によってはラベル作成が制限される場合があります。その場合はGmail上で手動作成してください（`GAS/MtgNotes/Processed`）。
