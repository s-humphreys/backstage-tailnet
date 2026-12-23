import {
  conditionLabel,
  findAccess,
  focus,
  formatPorts,
  groupEdges,
  groupNodes,
  nodeLabel,
} from './graph';
import { edge, node, port, snapshot } from './__testUtils__/fixtures';
import { Edge } from './types';

const all = (rest = {}) => [
  port('tcp', '*', rest),
  port('udp', '*', rest),
  port('icmp', '*', rest),
];

describe('groupNodes', () => {
  it('groups by owner, tag and kind, with services and networks last', () => {
    const groups = groupNodes([
      node('internet', { kind: 'internet' }),
      node('svc:a', { kind: 'service', tags: ['tag:web'] }),
      node('10.0.0.0/8', { kind: 'subnet' }),
      node('two-tags', { tags: ['tag:z', 'tag:b'] }),
      node('laptop', { owner: 'Alex' }),
      node('phone', { owner: 'Alex' }),
      node('theirs', { external: true, tags: ['tag:c'] }),
      node('user:1', { kind: 'user', name: 'Pat' }),
      node('unknown'),
    ]);
    expect(groups.map(g => [g.title, g.nodes.map(n => n.id)])).toEqual([
      ['Alex', ['laptop', 'phone']],
      ['Other devices', ['unknown']],
      ['tag:b', ['two-tags']],
      ['Shared with you', ['theirs']],
      ['Shared with others', ['user:1']],
      ['Services', ['svc:a']],
      ['Networks', ['10.0.0.0/8', 'internet']],
    ]);
  });

  it('keeps an owner and a tag of the same name apart', () => {
    const groups = groupNodes([
      node('a', { owner: 'tag:x' }),
      node('b', { tags: ['tag:x'] }),
    ]);
    expect(new Set(groups.map(g => g.id)).size).toBe(2);
  });
});

describe('groupEdges', () => {
  it('has one edge per pair of groups, and none inside a group', () => {
    const { nodes } = snapshot();
    const edges = [
      edge('laptop', 'svc:films'),
      edge('phone', 'svc:films'),
      edge('laptop', 'phone'),
      edge('ingress', 'laptop'),
      edge('gone', 'laptop'),
    ];
    expect(groupEdges(groupNodes(nodes), edges)).toEqual([
      { from: 'owner:Alex', to: 'services', conditional: false },
      { from: 'tag:k8s', to: 'owner:Alex', conditional: false },
    ]);
  });

  it('is only conditional when all the access is', () => {
    const groups = groupNodes(snapshot().nodes);
    const maybe = port('tcp', '22', { conditional: true });
    const conditional = (...edges: Edge[]) =>
      groupEdges(groups, edges).map(e => e.conditional);
    expect(conditional(edge('laptop', 'ingress', maybe))).toEqual([true]);
    for (const edges of [
      [edge('laptop', 'ingress', maybe), edge('phone', 'ingress')],
      [edge('phone', 'ingress'), edge('laptop', 'ingress', maybe)],
    ]) {
      expect(conditional(...edges)).toEqual([false]);
    }
  });
});

describe('formatPorts', () => {
  it.each([
    ['all ports', all()],
    [
      'tcp+udp 443',
      [port('tcp', '443'), port('udp', '443'), port('icmp', '*')],
    ],
    ['tcp 22, 443', [port('tcp', '443'), port('tcp', '22')]],
    ['tcp 22, udp 53', [port('tcp', '22'), port('udp', '53')]],
    ['tcp 80-90', [port('tcp', '80-90'), port('icmp', '*')]],
    ['ping only', [port('icmp', '*')]],
    ['tcp all ports', [port('tcp', '*'), port('tcp', '22')]],
    ['protocol 47', [port('47', '*')]],
    ['tcp 22', [port('tcp', '22'), port('tcp', '22', { ruleId: 'grants[1]' })]],
    ['sctp 5000', [port('sctp', '5000')]],
    ['on 10.0.0.5: tcp 22', [port('tcp', '22', { onlyDst: '10.0.0.5' })]],
    ['from 10.0.0.5: tcp 22', [port('tcp', '22', { onlySrc: '10.0.0.5' })]],
    [
      'tcp 80; on 10.0.0.5: all ports',
      [...all({ onlyDst: '10.0.0.5' }), port('tcp', '80')],
    ],
    ['tcp 22', [port('tcp', '22', { conditional: true })]],
    [
      'tcp 22; conditional: all ports',
      [port('tcp', '22'), port('icmp', '*'), ...all({ conditional: true })],
    ],
    [
      'tcp 20-30',
      [port('tcp', '20-30'), port('tcp', '22', { conditional: true })],
    ],
  ])('gives "%s"', (want, ports) => {
    expect(formatPorts(ports)).toBe(want);
  });
});

describe('conditionLabel', () => {
  it('says whether all or some of the access is conditional', () => {
    const yes = port('tcp', '22', { conditional: true });
    expect(conditionLabel([yes])).toBe('Conditional');
    expect(conditionLabel([yes, port('tcp', '80')])).toBe('Partly conditional');
    expect(conditionLabel([port('tcp', '80')])).toBeUndefined();
  });

  it('ignores conditional access that another rule gives anyway', () => {
    const yes = port('tcp', '22', { conditional: true });
    for (const ports of ['22', '20-30', '*']) {
      expect(conditionLabel([yes, port('tcp', ports)])).toBeUndefined();
    }
    const elsewhere = port('tcp', '22', { onlyDst: '10.0.0.5' });
    expect(conditionLabel([yes, elsewhere])).toBe('Partly conditional');
    expect(conditionLabel([yes, port('udp', '22')])).toBe('Partly conditional');
    expect(conditionLabel([yes, port('tcp', '23-30')])).toBe(
      'Partly conditional',
    );
  });
});

describe('focus and findAccess', () => {
  it('follow the direction of the access', () => {
    const s = snapshot();
    expect(focus('svc:films', s).inbound.map(e => e.src)).toEqual([
      'laptop',
      'phone',
    ]);
    expect(focus('svc:films', s).outbound).toEqual([]);
    expect(focus('laptop', s).outbound).toHaveLength(2);
    expect(findAccess('laptop', 'svc:films', s)).toBe(s.edges[0]);
    expect(findAccess('svc:films', 'laptop', s)).toBeUndefined();
  });
});

describe('nodeLabel', () => {
  it('uses the full name of a device from another tailnet', () => {
    const rest = { name: 'nas', dnsName: 'nas.y.ts.net' };
    expect(nodeLabel(node('1', rest))).toBe('nas');
    expect(nodeLabel(node('2', { ...rest, external: true }))).toBe(
      'nas.y.ts.net',
    );
  });
});
