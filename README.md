# Tailnet for Backstage

See your [Tailscale](https://tailscale.com) network in
[Backstage](https://backstage.io): a map of every device and service, and what
can reach what.

![The map in Backstage's default theme](docs/images/default-theme.png)

- **Map**: devices, services, subnets and exit nodes, grouped by owner or tag.
  Pick one to see what it can reach, what can reach it, on which ports, and the
  policy rule that allows it.
- **Access**: pick a source and a destination to see which ports are open
  between them, and the rule behind each.
- **Links to your catalog**: a device or service links to the catalog entity
  that has its hostname in a link.
- **Read-only**: it can't change anything in your tailnet.

It follows your theme, so it looks like the rest of your portal. This is the
same page in a custom one:

![The map in a custom theme](docs/images/custom-theme.png)

## How it works

There are two parts:

| Part                                           | What it does                                                                                                               |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [`services/tailnet-api`](services/tailnet-api) | A small service that reads the Tailscale API and works out the access. It keeps your Tailscale credential out of Backstage |
| [`plugins/tailnet`](plugins/tailnet)           | The page in Backstage, which reads from the service through Backstage's proxy                                              |

It shows what your policy allows, not the traffic. The service's README lists
[what it can't tell](services/tailnet-api#what-it-cant-tell).

## Set it up

### 1. Run the service

Try it first with a made-up tailnet, which needs no Tailscale account:

```sh
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/s-humphreys/backstage-tailnet-api:v1 serve --demo
```

For your own tailnet, [create a read-only OAuth client](services/tailnet-api#run-it)
and pass it in:

```sh
docker run --rm -p 127.0.0.1:8080:8080 \
  -e TS_OAUTH_CLIENT_ID -e TS_OAUTH_CLIENT_SECRET \
  ghcr.io/s-humphreys/backstage-tailnet-api:v1
```

> [!WARNING]
> The service has no login. Anyone who can reach its port sees your whole
> tailnet, so only let Backstage reach it, for example with a Kubernetes
> NetworkPolicy.

### 2. Let Backstage reach it

In `app-config.yaml`:

```yaml
proxy:
  endpoints:
    '/tailnet':
      target: http://localhost:8080
      allowedMethods: ['GET']
      credentials: require
```

Everyone who can sign in to your Backstage can then see the page.

### 3. Add the page

```sh
yarn --cwd packages/app add backstage-plugin-tailnet@https://github.com/s-humphreys/backstage-tailnet/releases/download/v1.0.0/backstage-plugin-tailnet.tgz
```

Use the version from the [latest release](https://github.com/s-humphreys/backstage-tailnet/releases/latest),
and the same one for the service.

**On the new frontend system**, that's all if your `app-config.yaml` has
`app.packages: all`. If not, add the plugin in `packages/app/src/App.tsx`:

```tsx
import tailnetPlugin from 'backstage-plugin-tailnet/alpha';

export default createApp({
  features: [tailnetPlugin],
});
```

**On the old one**, add the page in `packages/app/src/App.tsx`:

```tsx
import { TailnetPage } from 'backstage-plugin-tailnet';

// Inside <FlatRoutes>
<Route path="/tailnet" element={<TailnetPage />} />;
```

And a link to it in `packages/app/src/components/Root/Root.tsx`:

```tsx
import AccountTreeIcon from '@material-ui/icons/AccountTree';

<SidebarItem icon={AccountTreeIcon} to="tailnet" text="Tailnet" />;
```

## Which versions of Backstage

| Frontend system | Backstage      |
| --------------- | -------------- |
| New             | 1.57 and later |
| Old             | 1.46 and later |

Every change is tested in new Backstage apps on the oldest and the latest of
these, in a browser.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[Apache 2.0](LICENSE). This project isn't affiliated with Tailscale or
Backstage.
