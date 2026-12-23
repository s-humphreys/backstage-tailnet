import { useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderInTestApp } from '@backstage/test-utils';
import { edge, node, port, snapshot } from '../__testUtils__/fixtures';
import { Snapshot } from '../types';
import { AccessTab } from './AccessTab';

const show = (s: Snapshot, path = '/') =>
  renderInTestApp(<AccessTab snapshot={s} />, { routeEntries: [path] });
const answer = () => screen.getByRole('status');

describe('AccessTab', () => {
  it('shows the ports and the rule behind them', async () => {
    await show(snapshot(), '/?from=laptop&to=svc:films');
    expect(answer()).toHaveTextContent('laptop can reach films');
    expect(answer()).toHaveTextContent('tcp 443');
    expect(answer()).toHaveTextContent('acls[0]');
    expect(answer()).toHaveTextContent('Line 12');
    expect(answer()).toHaveTextContent('"dst": ["tag:web:443"]');
  });

  it('lists each rule once, with only its own ports', async () => {
    await show(
      snapshot({
        edges: [
          edge(
            'laptop',
            'ingress',
            port('tcp', '22'),
            port('icmp', '*'),
            port('tcp', '80', { ruleId: 'default', conditional: true }),
          ),
        ],
        rules: [
          { id: 'acls[0]', line: 3, text: 'one' },
          { id: 'default', line: 0, text: 'two' },
        ],
      }),
      '/?from=laptop&to=ingress',
    );
    const [first, second, ...rest] = within(answer()).getAllByRole('listitem');
    expect(rest).toEqual([]);
    expect(first).toHaveTextContent('tcp 22');
    expect(first).not.toHaveTextContent('Conditional');
    expect(second).toHaveTextContent('tcp 80');
    expect(second).toHaveTextContent('Conditional');
    expect(second).not.toHaveTextContent('Line');
  });

  it('says when there is no access', async () => {
    await show(snapshot(), '/?from=ingress&to=laptop');
    expect(answer()).toHaveTextContent("ingress can't reach laptop");
    expect(answer()).toHaveTextContent(
      'No rule allows it, or laptop blocks incoming connections.',
    );
    expect(answer()).not.toHaveTextContent('incomplete');
  });

  it('only blames the rules when nothing else could be the reason', async () => {
    await show(snapshot(), '/?from=ingress&to=svc:films');
    expect(answer()).toHaveTextContent('No rule allows it.');
  });

  it.each([
    ['laptop', 'new'],
    ['new', 'laptop'],
  ])(
    'explains that a device waits for approval (%s to %s)',
    async (...ends) => {
      await show(
        snapshot({ nodes: [node('laptop'), node('new', { pending: true })] }),
        `/?from=${ends[0]}&to=${ends[1]}`,
      );
      expect(answer()).toHaveTextContent(
        'new is waiting for approval, so it has no access yet.',
      );
      expect(answer()).not.toHaveTextContent('No rule');
    },
  );

  it('explains that Tailnet Lock keeps a device out', async () => {
    await show(
      snapshot({ nodes: [node('laptop'), node('unsigned', { locked: true })] }),
      '/?from=laptop&to=unsigned',
    );
    expect(answer()).toHaveTextContent(
      'unsigned is locked out by Tailnet Lock, so it has no access.',
    );
    expect(answer()).not.toHaveTextContent('No rule');
  });

  it('keeps what you are typing when the data refreshes', async () => {
    const Refreshing = () => {
      const [data, setData] = useState(snapshot());
      return (
        <>
          <button type="button" onClick={() => setData(snapshot())}>
            New data
          </button>
          <AccessTab snapshot={data} />
        </>
      );
    };
    await renderInTestApp(<Refreshing />, {
      routeEntries: ['/?from=laptop&to=ingress'],
    });
    const from = screen.getByLabelText('From');
    await userEvent.type(from, 'pho'); // Replaces what is there.
    expect(from).toHaveValue('pho');
    // Without moving the focus, as a refresh doesn't.
    fireEvent.click(screen.getByRole('button', { name: 'New data' }));
    expect(from).toHaveValue('pho');
  });

  it('does not state conditional access as fact', async () => {
    await show(snapshot(), '/?from=laptop&to=ingress');
    expect(answer()).toHaveTextContent('laptop may be able to reach ingress');
    expect(answer()).toHaveTextContent('This access is conditional');
  });

  it('does not sound sure when some rules could not be read', async () => {
    await show(snapshot({ warnings: ['a rule'] }), '/?from=ingress&to=laptop');
    expect(answer()).toHaveTextContent(
      "Some rules couldn't be read, so this may be incomplete.",
    );
  });

  it('lets you pick both ends, but only sources that can start connections', async () => {
    await show(
      snapshot({
        nodes: [
          ...snapshot().nodes,
          node('theirs', { external: true }),
          node('user:1', { kind: 'user', name: 'Pat' }),
        ],
      }),
    );
    expect(answer()).toHaveTextContent('Pick a source and a destination');

    await userEvent.click(screen.getByLabelText('From'));
    const names = () => screen.getAllByRole('option').map(o => o.textContent);
    expect(names()).toEqual(['laptop', 'phone', 'ingress', 'Pat']);
    await userEvent.click(screen.getByRole('option', { name: 'laptop' }));

    await userEvent.click(screen.getByLabelText('To'));
    expect(names()).toEqual([
      'laptop',
      'phone',
      'ingress',
      'theirs',
      'films',
      'Internet',
    ]);
    await userEvent.click(screen.getByRole('option', { name: 'films' }));
    expect(answer()).toHaveTextContent('laptop can reach films');
  });

  it('swaps the two ends', async () => {
    await show(snapshot(), '/?from=laptop&to=ingress');
    await userEvent.click(screen.getByRole('button', { name: 'Swap' }));
    expect(answer()).toHaveTextContent("ingress can't reach laptop");
  });

  it('cannot swap when the destination cannot be a source', async () => {
    await show(snapshot(), '/?from=laptop&to=svc:films');
    expect(screen.getByRole('button', { name: 'Swap' })).toBeDisabled();
  });

  it('does not call a device unreachable from itself', async () => {
    await show(snapshot(), '/?from=laptop&to=laptop');
    expect(answer()).toHaveTextContent('Pick two different');
  });
});
