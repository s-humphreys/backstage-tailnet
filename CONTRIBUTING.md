# Contributing

You need Go, Node 24 and Yarn.

```sh
yarn install
yarn start # the page at http://localhost:3000/tailnet, with made-up data
```

To run the checks:

```sh
yarn prettier:check && yarn lint && yarn tsc && CI=1 yarn test
cd services/tailnet-api && go vet ./... && go test -race ./...
```

Never put details of a real tailnet in code, tests, issues or screenshots. The
demo is there for that.

## Changing what the API returns

The plugin is tested with the API's own demo output. After changing it, run
`go test ./internal/tailnet -update` in `services/tailnet-api`. If the plugin's
types in `plugins/tailnet/src/types.ts` no longer match, `yarn tsc` fails.

## Testing in a real Backstage app

```sh
yarn build
yarn workspace backstage-plugin-tailnet pack --out /tmp/plugin.tgz
compat/run.sh new 0.9.5 /tmp/plugin.tgz
```

This makes a new app with that version of `@backstage/create-app`, installs the
plugin and checks the page in Chrome. Use `legacy` for the old frontend system.
It uses ports 3000, 7007 and 8080.

## Merging

Pull requests need the `ci` check, on a branch that's up to date with `main`.
After a merge, only the builds run. They push the API's image with the tag
`main` and one that sorts by time.

## Releasing

1. Set the version in `plugins/tailnet/package.json`, and merge that.
2. Tag it, for example `v0.2.0`, and push the tag.

That builds the API's image with that version and publishes the plugin to npm.
