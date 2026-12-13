#!/usr/bin/env bash
# 发布到 Netlify。用法：
#   deploy/deploy-netlify.sh [--site <站点ID或名称>] [--prod] [--dry-run]
# 不带 --prod 时仅创建预览（draft）部署。
set -euo pipefail
cd "$(dirname "$0")/.."

SITE="${NETLIFY_SITE_ID:-}"; PROD=""; DRY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --site)    SITE="${2:?--site 需要参数}"; shift 2;;
    --prod)    PROD="--prod"; shift;;
    --dry-run) DRY=1; shift;;
    -h|--help) sed -n '2,5p' "$0"; exit 0;;
    *) echo "未知参数：$1（使用 --help 查看用法）" >&2; exit 2;;
  esac
done

command -v node >/dev/null || { echo "✗ 未找到 node（需要 >= 20）" >&2; exit 1; }
command -v npx  >/dev/null || { echo "✗ 未找到 npx，请安装 Node.js" >&2; exit 1; }

echo "▶ 构建 dist/ ..."
node build-dist.mjs
[ -f dist/index.html ] || { echo "✗ dist/index.html 不存在，主站未就绪" >&2; exit 1; }
[ -d hub/netlify/functions ] || echo "⚠ 无 hub/netlify/functions，/api/* 将不可用"

ARGS=(deploy --dir dist --functions hub/netlify/functions $PROD)
[ -n "$SITE" ] && ARGS+=(--site "$SITE")

if [ "$DRY" = 1 ]; then
  echo "✓ 预检通过（--dry-run，未实际发布）"
  echo "  将执行：npx netlify-cli ${ARGS[*]}"
  [ -n "$SITE" ] || echo "  提示：未指定 --site / NETLIFY_SITE_ID，实际发布时将提示选择或需先 npx netlify-cli link"
  exit 0
fi

npx --yes netlify-cli "${ARGS[@]}"
