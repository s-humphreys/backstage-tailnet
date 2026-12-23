import { Edge, PortRule, Snapshot, TailnetNode } from './types';

export type Group = { id: string; title: string; nodes: TailnetNode[] };
export type GroupEdge = {
  from: string;
  to: string;
  /** All of the access is conditional. */
  conditional: boolean;
};

/** These come after the groups of the tailnet's own devices, in this order. */
const LAST = ['shared-in', 'people', 'services', 'networks'];

function groupOf(node: TailnetNode): { id: string; title: string } {
  if (node.kind === 'user')
    return { id: 'people', title: 'Shared with others' };
  if (node.kind === 'service') return { id: 'services', title: 'Services' };
  if (node.kind !== 'device') return { id: 'networks', title: 'Networks' };
  if (node.external) return { id: 'shared-in', title: 'Shared with you' };
  if (node.tags.length) {
    const [tag] = [...node.tags].sort();
    return { id: tag, title: tag };
  }
  return node.owner
    ? { id: `owner:${node.owner}`, title: node.owner }
    : { id: 'unowned', title: 'Other devices' };
}

/** Groups devices by owner or first tag, and everything else by kind. */
export function groupNodes(nodes: TailnetNode[]): Group[] {
  const groups = new Map<string, Group>();
  for (const node of nodes) {
    const { id, title } = groupOf(node);
    const group = groups.get(id) ?? { id, title, nodes: [] };
    group.nodes.push(node);
    groups.set(id, group);
  }
  for (const group of groups.values()) {
    group.nodes.sort((a, b) => a.name.localeCompare(b.name));
  }
  return [...groups.values()].sort(
    (a, b) =>
      LAST.indexOf(a.id) - LAST.indexOf(b.id) || a.title.localeCompare(b.title),
  );
}

/** The access between groups, whichever of their nodes have it. */
export function groupEdges(groups: Group[], edges: Edge[]): GroupEdge[] {
  const groupByNode = new Map(
    groups.flatMap(g => g.nodes.map(n => [n.id, g.id] as const)),
  );
  const found = new Map<string, GroupEdge>();
  for (const edge of edges) {
    const from = groupByNode.get(edge.src);
    const to = groupByNode.get(edge.dst);
    if (from && to && from !== to) {
      const key = JSON.stringify([from, to]);
      const conditional =
        (found.get(key)?.conditional ?? true) &&
        edge.ports.every(p => p.conditional);
      found.set(key, { from, to, conditional });
    }
  }
  return [...found.values()];
}

/** The access to and from one node. */
export function focus(
  id: string,
  { edges }: Snapshot,
): { inbound: Edge[]; outbound: Edge[] } {
  return {
    inbound: edges.filter(e => e.dst === id),
    outbound: edges.filter(e => e.src === id),
  };
}

export function findAccess(
  src: string,
  dst: string,
  { edges }: Snapshot,
): Edge | undefined {
  return edges.find(e => e.src === src && e.dst === dst);
}

function formatProtocols(rules: PortRule[]): string {
  const ports = (proto: string) => {
    const found = new Set(
      rules.filter(r => r.proto === proto).map(r => r.ports),
    );
    return found.has('*')
      ? 'all ports'
      : [...found].sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).join(', ');
  };
  const tcp = ports('tcp');
  const udp = ports('udp');
  const others = [...new Set(rules.map(r => r.proto))]
    .filter(p => !['tcp', 'udp', 'icmp'].includes(p))
    .map(p => {
      const name = /^\d+$/.test(p) ? `protocol ${p}` : p;
      const on = ports(p);
      return on === 'all ports' ? name : `${name} ${on}`;
    });

  const parts: string[] = [];
  if (tcp && tcp === udp) {
    parts.push(tcp === 'all ports' ? tcp : `tcp+udp ${tcp}`);
  } else {
    if (tcp) parts.push(`tcp ${tcp}`);
    if (udp) parts.push(`udp ${udp}`);
  }
  parts.push(...others);
  // Ping comes with any other access, so it's only worth saying on its own.
  return parts.join(', ') || 'ping only';
}

/** Whether one rule already allows everything that another does. */
function covers(a: PortRule, b: PortRule): boolean {
  const range = (ports: string) => {
    if (ports === '*') return [0, Infinity];
    const [first, last = first] = ports.split('-').map(Number);
    return [first, last];
  };
  const [aFirst, aLast] = range(a.ports);
  const [bFirst, bLast] = range(b.ports);
  return (
    a.proto === b.proto &&
    aFirst <= bFirst &&
    aLast >= bLast &&
    (!a.onlySrc || a.onlySrc === b.onlySrc) &&
    (!a.onlyDst || a.onlyDst === b.onlyDst)
  );
}

/** Leaves out conditional access that another rule gives unconditionally. */
function withoutCovered(ports: PortRule[]): PortRule[] {
  const certain = ports.filter(p => !p.conditional);
  return ports.filter(p => !p.conditional || !certain.some(c => covers(c, p)));
}

/**
 * Sums up ports in a few words, such as "tcp 22, 443". What limits them comes
 * first, so that it's still there if the end is cut off.
 */
export function formatPorts(ports: PortRule[]): string {
  const rules = withoutCovered(ports);
  const mixed = conditionLabel(ports) === 'Partly conditional';
  const byLimit = new Map<string, PortRule[]>();
  for (const p of rules) {
    const limit = [
      mixed && p.conditional && 'conditional',
      p.onlyDst && `on ${p.onlyDst}`,
      p.onlySrc && `from ${p.onlySrc}`,
    ]
      .filter(Boolean)
      .join(' ');
    byLimit.set(limit, [...(byLimit.get(limit) ?? []), p]);
  }
  const conditional = (limit: string) => Number(limit.startsWith('cond'));
  return [...byLimit]
    .sort(([a], [b]) => conditional(a) - conditional(b) || a.localeCompare(b))
    .map(([limit, some]) => (limit && `${limit}: `) + formatProtocols(some))
    .join('; ');
}

export function conditionLabel(ports: PortRule[]): string | undefined {
  const rules = withoutCovered(ports);
  if (!rules.some(p => p.conditional)) return undefined;
  return rules.every(p => p.conditional) ? 'Conditional' : 'Partly conditional';
}

/**
 * Two tailnets can each have a device of the same name, so ones from elsewhere
 * get their full name.
 */
export function nodeLabel(node: TailnetNode): string {
  return (node.external && node.dnsName) || node.name;
}
