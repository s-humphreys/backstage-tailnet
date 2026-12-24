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

Update `internal/server/openapi.json` too. The API's tests fail if it doesn't match
what's returned.

## Testing in a real Backstage app

```sh
yarn build
yarn workspace backstage-plugin-tailnet pack --out /tmp/plugin.tgz
compat/run.sh new 0.9.5 /tmp/plugin.tgz
```

This makes a new app with that version of `@backstage/create-app`, installs the
plugin and checks the page in Chrome. Use `legacy` for the old frontend system.
It uses ports 3000, 7007 and 8080.

## Merging and releasing

Pull requests need the `ci` check, on a branch that's up to date with `main`.

Each merge is released by itself. The title of the squashed commit decides the
version, so start the pull request's title with one of these:

| Title                                    | New version |
| ---------------------------------------- | ----------- |
| `feat: ...`                              | Minor       |
| `fix: ...` or `chore: ...`               | Patch       |
| `feat!: ...`, or any other type with `!` | Major       |
| Anything else, such as `docs: ...`       | None        |

A release has the plugin's package attached, and publishes the API's image under
the same version. A merge without a new version publishes nothing. The version in `plugins/tailnet/package.json` stays at 0.0.0.
