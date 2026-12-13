#!/usr/bin/env bash
# 发布到 Cloudflare Pages。用法：
#   deploy/deploy-cloudflare.sh [--project vancats-me] [--branch main] [--dry-run]
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="vancats-me"; BRANCH="main"; DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --project) PROJECT="${2:?--project 需要参数}"; shift 2;;
    --branch)  BRANCH="${2:?--branch 需要参数}"; shift 2;;
    --dry-run) DRY=1; shift;;
    -h|--help) sed -n '2,4p' "$0"; exit 0;;
    *) echo "未知参数：$1（使用 --help 查看用法）" >&2; exit 2;;
  esac
done

command -v node >/dev/null || { echo "✗ 未找到 node（需要 >= 20）" >&2; exit 1; }
command -v npx  >/dev/null || { echo "✗ 未找到 npx，请安装 Node.js" >&2; exit 1; }

echo "▶ 构建 dist/ 与 functions/ ..."
node build-dist.mjs
[ -f dist/index.html ] || { echo "✗ dist/index.html 不存在，主站未就绪" >&2; exit 1; }
[ -d functions ] || echo "⚠ 无 functions/，/api/* 将不可用"

if [ "$DRY" = 1 ]; then
  echo "✓ 预检通过（--dry-run，未实际发布）"
  echo "  将执行：npx wrangler pages deploy dist --project-name $PROJECT --branch $BRANCH"
  [ -n "${CLOUDFLARE_API_TOKEN:-}" ] || echo "  提示：未设置 CLOUDFLARE_API_TOKEN，实际发布前请先 npx wrangler login 或导出该变量"
  exit 0
fi

echo "▶ 发布到 Cloudflare Pages 项目 $PROJECT ($BRANCH) ..."
npx --yes wrangler pages deploy dist --project-name "$PROJECT" --branch "$BRANCH"
