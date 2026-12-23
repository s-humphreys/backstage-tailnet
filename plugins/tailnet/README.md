# backstage-plugin-tailnet

A [Backstage](https://backstage.io) page that maps your
[Tailscale](https://tailscale.com) network and shows what can reach what.

It needs a small service next to Backstage, `tailnet-api`, which reads the
Tailscale API. See
[how to set up both](https://github.com/s-humphreys/backstage-tailnet#set-it-up).

- `backstage-plugin-tailnet/alpha` is the plugin for the new frontend system.
- `backstage-plugin-tailnet` exports `TailnetPage` for the old one.
