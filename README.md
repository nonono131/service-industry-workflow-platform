# Claude Code GitHub Actions セットアップ

このリポジトリはClaude Code GitHub Actionsが設定されています。

## セットアップ手順

### 1. Claude GitHub Appのインストール
以下のリンクからClaude GitHub Appをインストールしてください：
https://github.com/apps/claude

### 2. 認証情報の設定
リポジトリのSettings → Secrets and variables → Actionsで以下のいずれかを設定：

- **ANTHROPIC_API_KEY**: Anthropic APIキー（推奨）
- **CLAUDE_CODE_OAUTH_TOKEN**: Claude Pro/MaxのOAuthトークン

### 3. 使用方法
Issue、Pull Request、またはコメントで `@claude` をメンションすると、Claude Code Actionが自動的に応答します。

例:
```
@claude このコードをレビューしてください
```

## ワークフロー設定
`.github/workflows/claude.yml` に設定ファイルが配置されています。

## セキュリティ
- APIキーは必ずGitHub Secretsで管理してください
- コード内に直接APIキーを記載しないでください
- 定期的にキーをローテーションすることを推奨します