# コントリビューションガイド

Musetterへの貢献に興味を持っていただきありがとうございます！

## 開発の始め方

1. このリポジトリをフォーク
2. フィーチャーブランチを作成 (`git checkout -b feature/amazing-feature`)
3. 変更をコミット (`git commit -m 'Add amazing feature'`)
4. ブランチをプッシュ (`git push origin feature/amazing-feature`)
5. プルリクエストを作成

## コーディング規約

- TypeScriptを使用
- oxlint のルールに従う（`pnpm lint` で確認、`pnpm lint:fix` で自動修正。設定は `.oxlintrc.json`）
- コードは `pnpm format`（oxfmt）で整形する
- 未使用のファイル・export・依存パッケージを残さない（`pnpm knip` で確認）
- テストは `tests/` に置き、`pnpm test` で実行する
- コンポーネントは関数コンポーネントで記述
- 日本語コメントOK

## コミットメッセージ

```
feat: 新機能追加
fix: バグ修正
docs: ドキュメント更新
style: コードスタイル変更
refactor: リファクタリング
test: テスト追加・修正
chore: ビルド・設定変更
```

## プルリクエスト

- 明確なタイトルと説明を記載
- 関連するissueがあればリンク
- スクリーンショットがあれば添付

## 質問・提案

issueを作成してください。
