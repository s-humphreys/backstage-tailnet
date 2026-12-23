import {
  createApiFactory,
  createPlugin,
  createRoutableExtension,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/core-plugin-api';
import { TailnetClient, tailnetApiRef } from './api';
import { rootRouteRef } from './routes';

export const tailnetPlugin = createPlugin({
  id: 'tailnet',
  routes: { root: rootRouteRef },
  apis: [
    createApiFactory({
      api: tailnetApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new TailnetClient(deps),
    }),
  ],
});

export const TailnetPage = tailnetPlugin.provide(
  createRoutableExtension({
    name: 'TailnetPage',
    component: () =>
      import('./components/TailnetPage').then(m => m.TailnetPage),
    mountPoint: rootRouteRef,
  }),
);
