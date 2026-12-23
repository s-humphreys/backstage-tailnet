import { TailnetNode } from '../types';
import { useStyles } from './styles';

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

export function ago(time: string, now = Date.now()): string {
  const elapsed = now - new Date(time).getTime();
  const found = UNITS.find(([, ms]) => elapsed >= ms);
  if (!found) return 'just now';
  const [unit, size] = found;
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
    -Math.round(elapsed / size),
    unit,
  );
}

function describe(node: TailnetNode): string {
  switch (node.kind) {
    case 'service':
      return 'Service';
    case 'subnet':
      return 'Subnet';
    case 'internet':
      return 'Through an exit node';
    case 'user':
      return 'Someone you share with';
    default:
      if (node.pending) return 'Waiting for approval';
      if (node.locked) return 'Locked out by Tailnet Lock';
      if (node.online) return 'Online';
      return node.lastSeen ? `Offline, seen ${ago(node.lastSeen)}` : 'Offline';
  }
}

export const NodeStatus = ({ node }: { node: TailnetNode }) => {
  const classes = useStyles();
  const online = node.online && !node.pending && !node.locked;
  return (
    <>
      {node.kind === 'device' && (
        <span
          aria-hidden
          className={`${classes.dot} ${online ? classes.dotOnline : ''}`}
        />
      )}
      {describe(node)}
    </>
  );
};
