import { useLocation } from 'react-router-dom';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { renderInTestApp, TestApiProvider } from '@backstage/test-utils';
import { tailnetApiRef } from '../api';
import { edge, node, snapshot } from '../__testUtils__/fixtures';
import { rootRouteRef } from '../routes';
import { Snapshot } from '../types';
import { TailnetPage } from './TailnetPage';

const Url = () => {
  const { pathname, search } = useLocation();
  return <span data-testid="url">{pathname + decodeURIComponent(search)}</span>;
};
const url = () => screen.getByTestId('url').textContent;

const crumbs = () => screen.getByRole('navigation', { name: 'Breadcrumb' });
const crumb = (name: string) => within(crumbs()).getByRole('link', { name });
const trail = () =>
  within(crumbs())
    .getAllByRole('listitem')
    .map(item => item.textContent);

const films = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'films',
    links: [{ url: 'not a url' }, { url: 'https://films.x.ts.net/web' }],
  },
};

const renderPage = async (
  getSnapshot: () => Promise<Snapshot>,
  { path = '/', getEntities = async () => ({ items: [films] }) } = {},
) => {
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [tailnetApiRef, { getSnapshot }],
        [catalogApiRef, { getEntities } as any],
      ]}
    >
      <TailnetPage />
      <Url />
    </TestApiProvider>,
    {
      routeEntries: [path],
      mountedRoutes: {
        '/': rootRouteRef,
        '/catalog/:namespace/:kind/:name': entityRouteRef,
      },
    },
  );
};
const show = (s: Snapshot, options = {}) => renderPage(async () => s, options);

describe('TailnetPage', () => {
  it('lists every node in its group, with its state in words', async () => {
    await show(snapshot());
    const alex = await screen.findByRole('region', { name: 'Alex' });
    expect(
      within(alex).getByRole('button', { name: /laptop/ }),
    ).toHaveTextContent('Online');
    expect(
      within(alex).getByRole('button', { name: /phone/ }),
    ).toHaveTextContent(/Offline/);
    for (const group of ['tag:k8s', 'Services', 'Networks']) {
      expect(screen.getByRole('region', { name: group })).toBeInTheDocument();
    }
  });

  it('only draws lines between groups until something is selected', async () => {
    const nodes = Array.from({ length: 20 }, (_, i) =>
      node(`n${i}`, { owner: ['A', 'B', 'C'][i % 3] }),
    );
    const edges = nodes.flatMap(a =>
      nodes.filter(b => a !== b).map(b => edge(a.id, b.id)),
    );
    await show(snapshot({ nodes, edges }));
    await screen.findByRole('region', { name: 'A' });
    expect(screen.getAllByTestId('group-edge')).toHaveLength(6);
  });

  it('animates the direction of every line, or only the picked ones', async () => {
    await show(
      snapshot({
        edges: [...snapshot().edges, edge('ingress', 'svc:films')],
      }),
    );
    const map = await screen.findByRole('group', { name: 'Map of groups' });
    expect(within(map).getAllByTestId('flow')).toHaveLength(3);
    await userEvent.click(within(map).getByRole('button', { name: /^Alex/ }));
    expect(within(map).getAllByTestId('flow')).toHaveLength(2);
  });

  it('does not animate a crowded map until something is picked', async () => {
    const nodes = Array.from({ length: 8 }, (_, i) =>
      node(`n${i}`, { owner: `P${i}` }),
    );
    const edges = nodes.flatMap(a =>
      nodes.filter(b => a !== b).map(b => edge(a.id, b.id)),
    );
    await show(snapshot({ nodes, edges }));
    const map = await screen.findByRole('group', { name: 'Map of groups' });
    expect(within(map).queryAllByTestId('flow')).toHaveLength(0);
    await userEvent.click(within(map).getByRole('button', { name: /^P0/ }));
    expect(within(map).getAllByTestId('flow')).toHaveLength(14);
  });

  it('animates the access of the selected node', async () => {
    await show(snapshot(), { path: '/?node=laptop' });
    await screen.findByRole('region', { name: 'Can reach' });
    expect(screen.getAllByTestId('flow')).toHaveLength(2);
  });

  it('says what a group can reach, and shows only that group', async () => {
    await show(snapshot());
    const map = await screen.findByRole('group', { name: 'Map of groups' });
    await userEvent.click(within(map).getByRole('button', { name: /^Alex/ }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Alex can reach Services. Alex may be able to reach tag:k8s. Nothing else can reach it.',
    );
    expect(
      screen.queryByRole('region', { name: 'Services' }),
    ).not.toBeInTheDocument();
  });

  it('shows what can reach the selected node, and keeps it in the URL', async () => {
    await show(snapshot());
    const services = await screen.findByRole('region', { name: 'Services' });
    await userEvent.click(
      within(services).getByRole('button', { name: /films/ }),
    );

    expect(url()).toBe('/?node=svc:films');
    const inbound = screen.getByRole('region', { name: 'Can be reached by' });
    expect(
      within(inbound).getByRole('button', { name: /laptop/ }),
    ).toHaveTextContent('tcp 443');
    expect(
      within(inbound).getByRole('button', { name: /phone/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Can reach' })).toHaveTextContent(
      'Nothing',
    );
    expect(
      within(inbound).getAllByRole('link', { name: /why/i })[0],
    ).toHaveAttribute('href', '/access?from=laptop&to=svc%3Afilms');

    await userEvent.click(
      within(inbound).getByRole('button', { name: /laptop/ }),
    );
    expect(url()).toBe('/?node=laptop');
    expect(
      within(screen.getByRole('region', { name: 'Can reach' })).getByText(
        'Conditional',
      ),
    ).toBeInTheDocument();

    await userEvent.click(crumb('Map'));
    expect(url()).toBe('/');
  });

  it('opens a node from the URL, and links it to the catalog', async () => {
    await show(snapshot(), { path: '/?node=svc:films' });
    expect(
      await screen.findByRole('region', { name: 'Can be reached by' }),
    ).toBeInTheDocument();
    expect(
      (await screen.findByText('Open in catalog')).closest('a'),
    ).toHaveAttribute('href', '/catalog/default/component/films');
  });

  it('shows the map for a node that is gone', async () => {
    await show(snapshot(), { path: '/?node=gone' });
    expect(
      await screen.findByRole('group', { name: 'Map of groups' }),
    ).toBeInTheDocument();
  });

  it('works without the catalog', async () => {
    await show(snapshot(), {
      path: '/?node=svc:films',
      getEntities: async () => {
        throw new Error('no catalog');
      },
    });
    expect(
      await screen.findByRole('region', { name: 'Can be reached by' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Open in catalog')).not.toBeInTheDocument();
  });

  it.each([
    ['LAPTOP', 'laptop'],
    ['tag:k8s', 'ingress'],
    ['alex', 'phone'],
    ['100.64.0.3', 'ingress'],
  ])('finds "%s"', async (text, found) => {
    await show(snapshot());
    await userEvent.type(await screen.findByRole('textbox'), text);
    expect(
      screen.getByRole('button', { name: new RegExp(`^${found}`) }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^films/ }),
    ).not.toBeInTheDocument();
  });

  it('says when nothing matches the search', async () => {
    await show(snapshot());
    await userEvent.type(await screen.findByRole('textbox'), 'zzz');
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument();
  });

  it('warns about old data and about rules it could not read', async () => {
    await show(
      snapshot({
        stale: true,
        error: "Tailscale couldn't be reached",
        warnings: ['acls[0] (line 1): "autogroup:new" isn\'t supported'],
      }),
    );
    expect(
      await screen.findByText(/Tailscale couldn't be reached/),
    ).toHaveTextContent(/2026/);
    expect(
      screen.getByText(/"autogroup:new" isn't supported/),
    ).toBeInTheDocument();
  });

  it('shows an error when there is no data', async () => {
    await renderPage(async () => {
      throw new Error('it broke');
    });
    await waitFor(() =>
      expect(screen.getAllByText(/it broke/).length).toBeGreaterThan(0),
    );
  });

  it('keeps the last data when a refresh fails', async () => {
    const getSnapshot = jest
      .fn()
      .mockResolvedValueOnce(snapshot())
      .mockRejectedValueOnce(new Error('it broke'))
      .mockResolvedValueOnce(snapshot());
    await renderPage(getSnapshot);
    await screen.findByRole('region', { name: 'Alex' });

    const refresh = screen.getByRole('button', { name: 'Refresh' });
    await userEvent.click(refresh);
    expect(await screen.findByText(/Couldn't refresh/)).toHaveTextContent(
      /it broke.*2026/,
    );
    expect(screen.getByRole('region', { name: 'Alex' })).toBeInTheDocument();

    await userEvent.click(refresh);
    await waitFor(() =>
      expect(screen.queryByText(/Couldn't refresh/)).not.toBeInTheDocument(),
    );
  });

  it('shows everything when a refresh removes the selected group', async () => {
    const [laptop, , ingress] = snapshot().nodes;
    await renderPage(
      jest
        .fn()
        .mockResolvedValueOnce(snapshot())
        .mockResolvedValueOnce(
          snapshot({ nodes: [laptop, ingress], edges: [] }),
        ),
    );
    const map = await screen.findByRole('group', { name: 'Map of groups' });
    await userEvent.click(
      within(map).getByRole('button', { name: /^Services/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(
      await screen.findByRole('region', { name: 'Alex' }),
    ).toBeInTheDocument();
  });

  it('moves the focus to the selected node', async () => {
    await show(snapshot());
    const alex = await screen.findByRole('region', { name: 'Alex' });
    await userEvent.click(within(alex).getByRole('button', { name: /laptop/ }));
    expect(screen.getByRole('heading', { name: 'laptop' })).toHaveFocus();
  });

  it('marks devices that wait for approval', async () => {
    await show(
      snapshot({ nodes: [node('new', { pending: true })], edges: [] }),
    );
    expect(
      await screen.findByRole('button', { name: /new/ }),
    ).toHaveTextContent('Waiting for approval');
  });

  it('marks devices that Tailnet Lock keeps out', async () => {
    await show(
      snapshot({ nodes: [node('unsigned', { locked: true })], edges: [] }),
    );
    expect(
      await screen.findByRole('button', { name: /unsigned/ }),
    ).toHaveTextContent('Locked out by Tailnet Lock');
  });

  it('says so when the tailnet is empty', async () => {
    await show(snapshot({ nodes: [], edges: [] }));
    expect(
      await screen.findByText('There is nothing on this tailnet yet.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('says which tailnet a shared-in device belongs to', async () => {
    const theirs = node('theirs', {
      external: true,
      dnsName: 'theirs.y.ts.net',
    });
    await show(snapshot({ nodes: [theirs], edges: [] }), {
      path: '/?node=theirs',
    });
    expect(
      await screen.findByText('Another tailnet, y.ts.net'),
    ).toBeInTheDocument();
  });

  it('does not say that of the tailnet’s own devices', async () => {
    await show(snapshot(), { path: '/?node=laptop' });
    await screen.findByRole('heading', { name: 'laptop' });
    expect(screen.queryByText(/Another tailnet/)).not.toBeInTheDocument();
  });

  describe('going back to the map', () => {
    const back = () => userEvent.click(crumb('Map'));

    it('returns the focus to the node you came from', async () => {
      await show(snapshot(), { path: '/?node=laptop' });
      await screen.findByRole('heading', { name: 'laptop' });
      await back();
      expect(screen.getByRole('button', { name: /^laptop/ })).toHaveFocus();
    });

    it('focuses the map if that node is filtered out', async () => {
      await show(snapshot());
      await userEvent.type(await screen.findByRole('textbox'), 'laptop');
      await userEvent.click(screen.getByRole('button', { name: /^laptop/ }));
      await userEvent.click(screen.getByRole('button', { name: /^films/ }));
      await back();
      expect(screen.getByRole('region', { name: 'Tailnet map' })).toHaveFocus();
    });

    it('leaves the focus alone when the page first opens', async () => {
      await show(snapshot());
      await screen.findByRole('group', { name: 'Map of groups' });
      expect(document.body).toHaveFocus();
    });
  });

  describe('breadcrumbs', () => {
    const open = (name: RegExp) =>
      userEvent.click(screen.getByRole('button', { name }));

    it('lead back through every node on the way', async () => {
      await show(snapshot());
      await screen.findByRole('group', { name: 'Map of groups' });
      expect(
        screen.queryByRole('navigation', { name: 'Breadcrumb' }),
      ).not.toBeInTheDocument();
      await open(/^phone/);
      await open(/^films/);
      await open(/^laptop/);
      expect(trail()).toEqual(['Map', 'phone', 'films', 'laptop']);

      await userEvent.click(crumb('phone'));
      expect(url()).toBe('/?node=phone');
      expect(trail()).toEqual(['Map', 'phone']);
      expect(screen.getByRole('heading', { name: 'phone' })).toHaveFocus();
    });

    it('do not grow when you return to a node', async () => {
      await show(snapshot(), { path: '/?node=laptop' });
      await screen.findByRole('heading', { name: 'laptop' });
      await open(/^films/);
      await open(/^laptop/);
      expect(trail()).toEqual(['Map', 'laptop']);
    });

    it('lead back from the reasons for access', async () => {
      await show(snapshot(), { path: '/?node=laptop' });
      await screen.findByRole('heading', { name: 'laptop' });
      await userEvent.click(screen.getByRole('link', { name: 'Why films?' }));
      expect(url()).toBe('/access?from=laptop&to=svc:films');
      expect(trail()).toEqual(['Map', 'laptop', 'Access']);

      // Asking about something else doesn't change where you came from.
      await userEvent.click(screen.getByLabelText('To'));
      await userEvent.click(screen.getByRole('option', { name: 'ingress' }));
      expect(url()).toBe('/access?from=laptop&to=ingress');
      expect(trail()).toEqual(['Map', 'laptop', 'Access']);

      await userEvent.click(crumb('Map'));
      expect(url()).toBe('/');
      expect(screen.getByRole('button', { name: /^laptop/ })).toHaveFocus();
    });

    it('are left out of the Access tab when it is opened by itself', async () => {
      await show(snapshot(), { path: '/access?from=laptop&to=svc:films' });
      await screen.findByText('laptop can reach films');
      expect(
        screen.queryByRole('navigation', { name: 'Breadcrumb' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('as time passes', () => {
    beforeEach(() => {
      jest.useFakeTimers({
        advanceTimers: true,
        now: new Date('2026-12-22T21:00:10Z'),
      });
    });
    afterEach(() => {
      jest.restoreAllMocks();
      jest.useRealTimers();
    });
    const pass = (ms: number) =>
      act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });

    it('refreshes itself every minute', async () => {
      const getSnapshot = jest
        .fn()
        .mockResolvedValueOnce(snapshot())
        .mockResolvedValue(
          snapshot({ nodes: [...snapshot().nodes, node('newcomer')] }),
        );
      await renderPage(getSnapshot);
      await screen.findByRole('region', { name: 'Alex' });
      expect(
        screen.queryByRole('button', { name: /newcomer/ }),
      ).not.toBeInTheDocument();
      await pass(61_000);
      expect(
        screen.getByRole('button', { name: /newcomer/ }),
      ).toBeInTheDocument();
    });

    it('waits while the page is hidden, then catches up', async () => {
      const getSnapshot = jest.fn(async () => snapshot());
      await renderPage(getSnapshot);
      await screen.findByRole('region', { name: 'Alex' });
      const before = getSnapshot.mock.calls.length;

      const visibility = jest
        .spyOn(document, 'visibilityState', 'get')
        .mockReturnValue('hidden');
      await pass(300_000);
      expect(getSnapshot).toHaveBeenCalledTimes(before);

      visibility.mockReturnValue('visible');
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(getSnapshot).toHaveBeenCalledTimes(before + 1);
    });

    it('always says how old the data is', async () => {
      await renderPage(
        jest
          .fn()
          .mockResolvedValueOnce(snapshot())
          .mockRejectedValue(new Error('it broke')),
      );
      expect(await screen.findByText('Updated just now')).toBeInTheDocument();
      await pass(180_000);
      expect(screen.getByText('Updated 3 minutes ago')).toBeInTheDocument();
    });
  });
});
