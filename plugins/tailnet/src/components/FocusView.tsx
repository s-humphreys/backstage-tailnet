import { Fragment } from 'react';
import { useRouteRef } from '@backstage/core-plugin-api';
import { Link } from '@backstage/core-components';
import { conditionLabel, focus, formatPorts, nodeLabel } from '../graph';
import { rootRouteRef } from '../routes';
import { Edge, Snapshot, TailnetNode } from '../types';
import { NodeDetails } from './NodeDetails';
import { NodeIcon } from './NodeIcon';
import { ROW_HEIGHT, useStyles } from './styles';

/** Lines between a column of rows and the node beside it. */
const Lines = ({ edges, inbound }: { edges: Edge[]; inbound: boolean }) => {
  const classes = useStyles();
  const height = Math.max(edges.length, 1) * ROW_HEIGHT;
  // Level with the middle of the rows, or the top of the node if there are many.
  const middle = Math.min(height / 2, ROW_HEIGHT * 1.5) - 4;
  return (
    <svg
      className={classes.lines}
      style={{ gridArea: inbound ? 'inLines' : 'outLines', height }}
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {edges.map((e, i) => {
        const y = i * ROW_HEIGHT + ROW_HEIGHT / 2 - 4;
        const [from, to] = inbound ? [y, middle] : [middle, y];
        const d = `M0 ${from} C50 ${from} 50 ${to} 100 ${to}`;
        return (
          <Fragment key={`${e.src} ${e.dst}`}>
            <path
              className={`${classes.line} ${classes.lineActive} ${
                e.ports.every(p => p.conditional) ? classes.lineConditional : ''
              }`}
              d={d}
            />
            <path
              data-testid="flow"
              className={`${classes.flow} ${classes.flowActive}`}
              d={d}
            />
          </Fragment>
        );
      })}
    </svg>
  );
};

const Side = ({
  title,
  edges,
  inbound,
  nodes,
  trail,
  onSelect,
}: {
  title: string;
  edges: Edge[];
  inbound: boolean;
  nodes: Map<string, TailnetNode>;
  /** The nodes on the way here, with this one. */
  trail: string[];
  onSelect(id: string): void;
}) => {
  const classes = useStyles();
  const root = useRouteRef(rootRouteRef)().replace(/\/$/, '');
  return (
    <section aria-label={title} style={{ gridArea: inbound ? 'in' : 'out' }}>
      <h3 className={classes.sideTitle}>
        {title} <span className={classes.count}>{edges.length || ''}</span>
      </h3>
      {edges.length === 0 && <div className={classes.none}>Nothing</div>}
      <ul className={classes.rows}>
        {edges.map(e => {
          const other = nodes.get(inbound ? e.src : e.dst)!;
          const ports = formatPorts(e.ports);
          const condition = conditionLabel(e.ports);
          return (
            <li key={other.id} className={classes.row}>
              <button
                type="button"
                className={classes.rowButton}
                onClick={() => onSelect(other.id)}
              >
                <NodeIcon node={other} />
                <span className={classes.nodeText}>
                  <span
                    className={classes.nodeName}
                    style={{ display: 'block' }}
                  >
                    {nodeLabel(other)}
                  </span>
                  <span className={classes.ports} title={ports}>
                    {ports}
                  </span>
                </span>
                {condition && <span className={classes.tag}>{condition}</span>}
              </button>
              <Link
                to={`${root}/access?${new URLSearchParams({
                  from: e.src,
                  to: e.dst,
                })}`}
                state={{ trail }}
                aria-label={`Why ${nodeLabel(other)}?`}
              >
                Why?
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/** One node, between what can reach it and what it can reach. */
export const FocusView = ({
  node,
  snapshot,
  trail,
  catalogLink,
  onSelect,
}: {
  node: TailnetNode;
  snapshot: Snapshot;
  /** The nodes that were opened on the way here. */
  trail: string[];
  catalogLink?: string;
  onSelect(id: string): void;
}) => {
  const classes = useStyles();
  const nodes = new Map(snapshot.nodes.map(n => [n.id, n]));
  const byName = (end: 'src' | 'dst') => (a: Edge, b: Edge) =>
    nodeLabel(nodes.get(a[end])!).localeCompare(nodeLabel(nodes.get(b[end])!));
  const { inbound, outbound } = focus(node.id, snapshot);
  inbound.sort(byName('src'));
  outbound.sort(byName('dst'));

  return (
    <div key={node.id} className={`${classes.focus} ${classes.appear}`}>
      <Side
        title="Can be reached by"
        edges={inbound}
        inbound
        nodes={nodes}
        trail={[...trail, node.id]}
        onSelect={onSelect}
      />
      <Lines edges={inbound} inbound />
      <NodeDetails
        node={node}
        snapshot={snapshot}
        catalogLink={catalogLink}
        onSelect={onSelect}
      />
      <Lines edges={outbound} inbound={false} />
      <Side
        title="Can reach"
        edges={outbound}
        inbound={false}
        nodes={nodes}
        trail={[...trail, node.id]}
        onSelect={onSelect}
      />
    </div>
  );
};
