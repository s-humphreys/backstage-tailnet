import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import AccountTreeIcon from '@material-ui/icons/AccountTree';
import { TailnetClient, tailnetApiRef } from './api';
import { rootRouteRef } from './routes';

const tailnetApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: tailnetApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new TailnetClient(deps),
    }),
});

const tailnetPage = PageBlueprint.make({
  params: {
    path: '/tailnet',
    title: 'Tailnet',
    icon: <AccountTreeIcon fontSize="inherit" />,
    routeRef: rootRouteRef,
    // The page has a header of its own.
    noHeader: true,
    loader: () =>
      import('./components/RoutedTailnetPage').then(m => (
        <m.RoutedTailnetPage />
      )),
  },
});

/** The plugin for apps on Backstage's new frontend system. */
export default createFrontendPlugin({
  pluginId: 'tailnet',
  title: 'Tailnet',
  icon: <AccountTreeIcon fontSize="inherit" />,
  extensions: [tailnetApi, tailnetPage],
  routes: { root: rootRouteRef },
});
