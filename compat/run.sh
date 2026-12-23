#!/usr/bin/env bash
# Installs the built plugin in a new Backstage app, and checks the page in a
# browser. The data is tailnet-api's demo, through Backstage's own proxy.
#
#   compat/run.sh <legacy|new> <version of @backstage/create-app> <plugin.tgz>
#
# Set KEEP_RUNNING=1 to leave the app up at http://localhost:3000.
set -euo pipefail

system=$1 create_app=$2 plugin=$(realpath "$3")
here=$(cd "$(dirname "$0")" && pwd)
work=${WORK_DIR:-$(mktemp -d)}
app=$work/app

pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill -- "-$pid" 2>/dev/null || true; done
}
trap cleanup EXIT
set -m # Each background job gets a process group, so cleanup stops all of it.

# The template that --legacy and --next pick changed when the new frontend
# system became the default.
flags=$(npx --yes "@backstage/create-app@$create_app" --help)
case $system in
  legacy) [[ $flags == *--legacy* ]] && flag=--legacy || flag= ;;
  new) [[ $flags == *--next* ]] && flag=--next || flag= ;;
  *) echo "unknown frontend system: $system" >&2; exit 1 ;;
esac
BACKSTAGE_APP_NAME=compat npx --yes "@backstage/create-app@$create_app" \
  ${flag:+"$flag"} --path "$app" --skip-install

cd "$app"
cat >app-config.local.yaml <<'YAML'
backend:
  database:
    client: better-sqlite3
    connection: ':memory:'
proxy:
  endpoints:
    '/tailnet':
      target: http://127.0.0.1:8080
      allowedMethods: ['GET']
      credentials: require
YAML
export YARN_ENABLE_IMMUTABLE_INSTALLS=false
node "$here/lock-release.mjs" "$app"
yarn install
yarn workspace app add "backstage-plugin-tailnet@file:$plugin"
# The new system finds the plugin by itself.
if [[ $system == legacy ]]; then node "$here/add-legacy-route.mjs" "$app"; fi
yarn tsc

(cd "$here/../services/tailnet-api" && go build -o "$work/tailnet-api" .)
"$work/tailnet-api" serve --demo --listen 127.0.0.1:8080 &
pids+=($!)
yarn start >"$work/app.log" 2>&1 &
pids+=($!)

for url in http://localhost:3000 http://localhost:7007/.backstage/health/v1/readiness; do
  curl --silent --show-error --fail --output /dev/null \
    --retry 90 --retry-delay 2 --retry-all-errors "$url" 2>/dev/null ||
    { tail -n 60 "$work/app.log"; echo "$url didn't come up" >&2; exit 1; }
done

cd "$here/.."
yarn playwright test --config compat/playwright.config.ts
if [[ ${KEEP_RUNNING:-} ]]; then wait; fi
