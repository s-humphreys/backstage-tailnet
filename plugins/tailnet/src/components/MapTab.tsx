import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import AppsIcon from '@material-ui/icons/Apps';
import DevicesIcon from '@material-ui/icons/Devices';
import NetworkIcon from '@material-ui/icons/DeviceHub';
import PersonIcon from '@material-ui/icons/Person';
import SearchIcon from '@material-ui/icons/Search';
import { groupEdges, groupNodes, nodeLabel } from '../graph';
import { Snapshot, TailnetNode } from '../types';
import { Crumbs, extendTrail, useViewState } from './Crumbs';
import { FocusView } from './FocusView';
import { GroupMap } from './GroupMap';
import { NodeIcon } from './NodeIcon';
import { NodeStatus } from './NodeStatus';
import { useStyles } from './styles';
import { useCatalogLinks } from './useCatalogLinks';

const Stat = (props: { icon: ReactNode; value: ReactNode; label: string }) => {
  const classes = useStyles();
  return (
    <div className={classes.stat}>
      <span className={classes.icon}>{props.icon}</span>
      <div>
        <div className={classes.statValue}>{props.value}</div>
        <div className={classes.statLabel}>{props.label}</div>
      </div>
    </div>
  );
};

const Stats = ({ nodes }: { nodes: TailnetNode[] }) => {
  const classes = useStyles();
  const count = (...kinds: string[]) =>
    nodes.filter(n => kinds.includes(n.kind)).length;
  const online = nodes.filter(n => n.kind === 'device' && n.online).length;
  const people = count('user');
  return (
    <div className={classes.stats}>
      <Stat
        icon={<DevicesIcon />}
        value={
          <>
            {online}
            <span className={classes.count}> / {count('device')}</span>
          </>
        }
        label="Devices online"
      />
      <Stat icon={<AppsIcon />} value={count('service')} label="Services" />
      <Stat
        icon={<NetworkIcon />}
        value={count('subnet', 'internet')}
        label="Networks"
      />
      {people > 0 && (
        <Stat icon={<PersonIcon />} value={people} label="Shared with" />
      )}
    </div>
  );
};

function matches(node: TailnetNode, text: string): boolean {
  return [node.name, node.dnsName, node.owner, ...node.tags, ...node.addresses]
    .filter(Boolean)
    .some(s => s!.toLowerCase().includes(text));
}

export const MapTab = ({ snapshot }: { snapshot: Snapshot }) => {
  const classes = useStyles();
  const catalogLinks = useCatalogLinks();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [pickedGroup, setPickedGroup] = useState<string>();

  const groups = useMemo(() => groupNodes(snapshot.nodes), [snapshot]);
  const edges = useMemo(
    () => groupEdges(groups, snapshot.edges),
    [groups, snapshot],
  );

  // A refresh can remove the group that was picked.
  const selectedGroup = groups.find(g => g.id === pickedGroup)?.id;

  const { trail = [], ...state } = useViewState();
  const node = snapshot.nodes.find(n => n.id === params.get('node'));
  const select = (id: string) =>
    setParams(
      { node: id },
      { state: { trail: node ? extendTrail(trail, node.id, id) : [] } },
    );

  // Going back removes the link that did it, so keyboards and screen readers
  // go on from the node they came from, or the map if that isn't listed.
  const map = useRef<HTMLElement>(null);
  const cameFrom = useRef(state.cameFrom);
  const cameFromCard = useRef<HTMLButtonElement>(null);
  const nodeId = node?.id;
  useEffect(() => {
    if (!nodeId && cameFrom.current) {
      (cameFromCard.current ?? map.current)?.focus();
    }
    cameFrom.current = nodeId;
  }, [nodeId]);

  if (node) {
    return (
      <div className={classes.page}>
        <Crumbs
          trail={trail}
          current={nodeLabel(node)}
          cameFrom={node.id}
          snapshot={snapshot}
        />
        <FocusView
          node={node}
          snapshot={snapshot}
          trail={trail}
          catalogLink={catalogLinks.get(node.dnsName ?? '')}
          onSelect={select}
        />
      </div>
    );
  }

  if (!groups.length) return <p>There is nothing on this tailnet yet.</p>;

  const text = search.trim().toLowerCase();
  const shown = groups
    .filter(g => text || !selectedGroup || g.id === selectedGroup)
    .map(g => ({ ...g, nodes: g.nodes.filter(n => matches(n, text)) }))
    .filter(g => g.nodes.length);

  return (
    <section
      ref={map}
      tabIndex={-1}
      aria-label="Tailnet map"
      className={`${classes.page} ${classes.noOutline}`}
    >
      <Stats nodes={snapshot.nodes} />
      <GroupMap
        groups={groups}
        edges={edges}
        selected={selectedGroup}
        onSelect={setPickedGroup}
      />
      <label className={classes.search}>
        <SearchIcon aria-hidden />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search names, tags, owners and addresses"
          aria-label="Search the tailnet"
        />
      </label>
      {!shown.length && <p>Nothing matches “{search}”.</p>}
      {shown.map(g => (
        <section key={g.id} aria-label={g.title} className={classes.appear}>
          <h2 className={classes.sectionTitle}>
            {g.title} <span className={classes.count}>{g.nodes.length}</span>
          </h2>
          <div className={classes.cards}>
            {g.nodes.map(n => (
              <button
                key={n.id}
                ref={n.id === cameFrom.current ? cameFromCard : undefined}
                type="button"
                className={classes.node}
                onClick={() => select(n.id)}
              >
                <NodeIcon node={n} />
                <span className={classes.nodeText}>
                  <div className={classes.nodeName}>{nodeLabel(n)}</div>
                  <div className={classes.nodeMeta}>
                    <NodeStatus node={n} />
                  </div>
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
};
