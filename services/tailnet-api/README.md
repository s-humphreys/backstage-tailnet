# tailnet-api

Shows what can reach what on a Tailscale network. It reads the devices,
services and policy file from the Tailscale API, works out who has access to
what, and serves the result as JSON for the Tailnet page in Backstage
(`plugins/tailnet`). It never changes anything.

## Try it

No Tailscale needed. The demo is a made-up tailnet:

```sh
go run . serve --demo
curl localhost:8080/v1/snapshot
```

## Run it

Create an OAuth client in the Tailscale admin console, under **Settings**,
**Trust credentials**, with only these scopes, all read-only:

| Scope                             | For                            |
| --------------------------------- | ------------------------------ |
| `devices:core:read`               | The devices                    |
| `devices:posture_attributes:read` | Required by `policy_file:read` |
| `devices:routes:read`             | Subnets and exit nodes         |
| `services:read`                   | Tailscale Services             |
| `users:read`                      | Owners' names and roles        |
| `policy_file:read`                | The access rules               |

Set `TS_OAUTH_CLIENT_ID` and `TS_OAUTH_CLIENT_SECRET`, then:

| Command              | What it does                                                                           |
| -------------------- | -------------------------------------------------------------------------------------- |
| `tailnet-api serve`  | Serves on `:8080`. `--listen` changes the address                                      |
| `tailnet-api verify` | Checks the results against Tailscale's own policy tests, and fails if one doesn't pass |

| Endpoint            | Returns                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| `GET /v1/snapshot`  | Every node, the access between them, the rules behind it, and warnings |
| `GET /healthz`      | 200 while the process is up                                            |
| `GET /openapi.json` | The OpenAPI definition, which Backstage's catalog can show             |

A snapshot is cached for a minute. If Tailscale can't be reached, the last one
is served with `"stale": true`.

**There is no login.** Anyone who can reach the port sees the whole tailnet, so
only let Backstage reach it.

## What it can't tell

- Traffic. It shows what is allowed, not what is used.
- Conditional access. Rules with `srcPosture` or `via`, and access to or from
  shared machines, are marked `conditional`.
- Parts of the policy it doesn't know. They become `warnings`.
- Which devices host a service. It's shown with access even if Tailnet Lock
  keeps out all of its hosts.

A rule for part of a routed subnet, such as one printer, has the address in
`onlySrc` or `onlyDst`.

`verify` covers TCP and UDP access between devices, tags and services. It
reports how many pairs a Tailscale policy test can't express.
