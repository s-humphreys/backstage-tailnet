import { createDevApp } from '@backstage/frontend-dev-utils';
import {
  ApiBlueprint,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import tailnetPlugin from '../src/alpha';
import { tailnetApiRef } from '../src/api';
import { demoSnapshot } from '../src/__testUtils__/demoSnapshot';

/** Shows tailnet-api's demo, without needing it to run. */
const demo = createFrontendModule({
  pluginId: 'tailnet',
  extensions: [
    ApiBlueprint.make({
      params: defineParams =>
        defineParams({
          api: tailnetApiRef,
          deps: {},
          factory: () => ({
            getSnapshot: async () => ({
              ...demoSnapshot,
              generatedAt: new Date().toISOString(),
            }),
          }),
        }),
    }),
  ],
});

const emptyCatalog = createFrontendModule({
  pluginId: 'catalog',
  extensions: [
    ApiBlueprint.make({
      params: defineParams =>
        defineParams({
          api: catalogApiRef,
          deps: {},
          factory: () => catalogApiMock(),
        }),
    }),
  ],
});

createDevApp({ features: [catalogPlugin, emptyCatalog, tailnetPlugin, demo] });
