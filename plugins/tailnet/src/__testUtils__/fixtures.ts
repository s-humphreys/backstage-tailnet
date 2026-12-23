import { Edge, PortRule, Snapshot, TailnetNode } from '../types';

/** A small tailnet for tests. */
export const node = (
  id: string,
  rest: Partial<TailnetNode> = {},
): TailnetNode => ({
  id,
  kind: 'device',
  name: id,
  addresses: [],
  tags: [],
  external: false,
  pending: false,
  locked: false,
  ...(rest.kind && rest.kind !== 'device' ? {} : { online: true }),
  ...rest,
});

export const port = (
  proto: string,
  ports: string,
  rest: Partial<PortRule> = {},
): PortRule => ({
  proto,
  ports,
  ruleId: 'acls[0]',
  conditional: false,
  ...rest,
});

export const edge = (src: string, dst: string, ...ports: PortRule[]): Edge => ({
  src,
  dst,
  ports: ports.length ? ports : [port('tcp', '443'), port('icmp', '*')],
});

export const snapshot = (rest: Partial<Snapshot> = {}): Snapshot => ({
  generatedAt: '2026-12-22T21:00:00Z',
  stale: false,
  nodes: [
    node('laptop', { owner: 'Alex', os: 'macOS', addresses: ['100.64.0.1'] }),
    node('phone', {
      owner: 'Alex',
      online: false,
      lastSeen: '2026-12-20T21:00:00Z',
    }),
    node('ingress', { tags: ['tag:k8s'], addresses: ['100.64.0.3'] }),
    node('svc:films', {
      kind: 'service',
      name: 'films',
      dnsName: 'films.x.ts.net',
      tags: ['tag:web'],
    }),
    node('internet', { kind: 'internet', name: 'Internet' }),
  ],
  edges: [
    edge('laptop', 'svc:films'),
    edge('phone', 'svc:films'),
    edge('laptop', 'ingress', port('tcp', '22', { conditional: true })),
  ],
  rules: [
    {
      id: 'acls[0]',
      line: 12,
      text: '{"action": "accept", "src": ["autogroup:member"], "dst": ["tag:web:443"]}',
    },
  ],
  warnings: [],
  ...rest,
});
