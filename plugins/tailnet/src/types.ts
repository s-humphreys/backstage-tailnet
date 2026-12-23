/** What tailnet-api returns. See services/tailnet-api/internal/model. */

export type NodeKind = 'device' | 'service' | 'subnet' | 'internet' | 'user';

export interface TailnetNode {
  id: string;
  kind: NodeKind;
  name: string;
  dnsName?: string;
  addresses: string[];
  /** The owner's display name. Tagged devices have none. */
  owner?: string;
  tags: string[];
  os?: string;
  /** Only devices have this. */
  online?: boolean;
  lastSeen?: string;
  /** Shared in from another tailnet. */
  external: boolean;
  /** Waiting for an admin's approval, so it has no access. */
  pending: boolean;
  /** Kept out by Tailnet Lock, so it has no access. */
  locked: boolean;
  /** For a subnet or the internet, the devices that route to it. */
  via?: string[];
}

export interface PortRule {
  /** "tcp", "udp", "icmp" or an IANA protocol number. */
  proto: string;
  /** A port, a range such as "80-443", or "*". */
  ports: string;
  ruleId: string;
  /** Also depends on device posture, routing or sharing. */
  conditional: boolean;
  /** Set when the rule covers only part of a subnet. */
  onlySrc?: string;
  onlyDst?: string;
}

export interface Edge {
  src: string;
  dst: string;
  ports: PortRule[];
}

export interface Rule {
  id: string;
  /** 0 for the default rule, which isn't in the policy file. */
  line: number;
  text: string;
}

export interface Snapshot {
  generatedAt: string;
  /** Tailscale couldn't be reached since `generatedAt`. */
  stale: boolean;
  error?: string;
  nodes: TailnetNode[];
  edges: Edge[];
  rules: Rule[];
  warnings: string[];
}
