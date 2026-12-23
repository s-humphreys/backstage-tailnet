import { ReactNode, useEffect, useRef } from 'react';
import Button from '@material-ui/core/Button';
import { LinkButton } from '@backstage/core-components';
import { nodeLabel } from '../graph';
import { Snapshot, TailnetNode } from '../types';
import { NodeIcon } from './NodeIcon';
import { NodeStatus } from './NodeStatus';
import { useStyles } from './styles';

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </>
);

/** The tailnet's domain, such as "example.ts.net". */
const tailnetOf = ({ dnsName }: TailnetNode) =>
  dnsName?.split('.').slice(1).join('.');

export const NodeDetails = ({
  node,
  snapshot,
  catalogLink,
  onSelect,
}: {
  node: TailnetNode;
  snapshot: Snapshot;
  catalogLink?: string;
  onSelect(id: string): void;
}) => {
  const classes = useStyles();
  // The button that led here is gone, so keyboards and screen readers go on
  // from the name.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const routers = snapshot.nodes.filter(n => node.via?.includes(n.id));
  return (
    <div className={classes.details}>
      <div className={classes.detailsHead}>
        <NodeIcon node={node} />
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {nodeLabel(node)}
          </h2>
          <span className={classes.muted}>
            <NodeStatus node={node} />
          </span>
        </div>
      </div>
      <dl>
        {node.external && (
          <Fact name="Belongs to">
            {['Another tailnet', tailnetOf(node)].filter(Boolean).join(', ')}
          </Fact>
        )}
        {node.owner && <Fact name="Owner">{node.owner}</Fact>}
        {node.tags.length > 0 && (
          <Fact name="Tags">
            {node.tags.map(tag => (
              <span
                key={tag}
                className={classes.tag}
                style={{ marginRight: 4 }}
              >
                {tag}
              </span>
            ))}
          </Fact>
        )}
        {node.os && <Fact name="System">{node.os}</Fact>}
        {node.dnsName && <Fact name="Address">{node.dnsName}</Fact>}
        {node.kind !== 'subnet' && node.addresses.length > 0 && (
          <Fact name="IP">{node.addresses.join(', ')}</Fact>
        )}
        {routers.length > 0 && (
          <Fact name="Through">
            {routers.map(r => (
              <Button key={r.id} size="small" onClick={() => onSelect(r.id)}>
                {nodeLabel(r)}
              </Button>
            ))}
          </Fact>
        )}
      </dl>
      {catalogLink && (
        <LinkButton to={catalogLink} color="primary" variant="outlined">
          Open in catalog
        </LinkButton>
      )}
    </div>
  );
};
