#!/usr/bin/env bash
# Packs the plugin and publishes the image, both under the new version.
# semantic-release runs this before it creates the release, so if it fails
# there's no release.
set -euo pipefail

version=$1
image=ghcr.io/$GITHUB_REPOSITORY-api

npm pkg set version="$version" --prefix plugins/tailnet
yarn workspace backstage-plugin-tailnet pack --out "$PWD/backstage-plugin-tailnet.tgz"

docker buildx build services/tailnet-api \
  --platform linux/amd64,linux/arm64 \
  --label "org.opencontainers.image.source=https://github.com/$GITHUB_REPOSITORY" \
  --label "org.opencontainers.image.revision=$GITHUB_SHA" \
  --label "org.opencontainers.image.version=v$version" \
  --label "org.opencontainers.image.licenses=Apache-2.0" \
  --tag "$image:v$version" \
  --tag "$image:v${version%.*}" \
  --tag "$image:v${version%%.*}" \
  --push
