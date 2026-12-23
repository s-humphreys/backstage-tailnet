import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  ApiBlueprint,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { demoSnapshot } from './__testUtils__/demoSnapshot';
import tailnetPlugin from './alpha';
import { tailnetApiRef } from './api';

const replaceApis = [
  createFrontendModule({
    pluginId: 'tailnet',
    extensions: [
      ApiBlueprint.make({
        params: defineParams =>
          defineParams({
            api: tailnetApiRef,
            deps: {},
            factory: () => ({ getSnapshot: async () => demoSnapshot }),
          }),
      }),
    ],
  }),
  createFrontendModule({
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
  }),
];

describe('the plugin on the new frontend system', () => {
  it('shows the demo tailnet at /tailnet, and opens a device', async () => {
    renderTestApp({
      features: [catalogPlugin, tailnetPlugin, ...replaceApis],
      initialRouteEntries: ['/tailnet'],
    });
    const alex = await screen.findByRole('region', { name: 'alex' });
    await userEvent.click(
      within(alex).getByRole('button', { name: /alex-laptop/ }),
    );
    expect(
      await screen.findByRole('navigation', { name: 'Breadcrumb' }),
    ).toHaveTextContent('alex-laptop');
  });
});
