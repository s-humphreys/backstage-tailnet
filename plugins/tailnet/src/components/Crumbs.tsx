import Breadcrumbs from '@material-ui/core/Breadcrumbs';
import { useLocation } from 'react-router-dom';
import { Link } from '@backstage/core-components';
import { useRouteRef } from '@backstage/core-plugin-api';
import { nodeLabel } from '../graph';
import { rootRouteRef } from '../routes';
import { Snapshot } from '../types';

/** What each view keeps in the browser's history, next to its URL. */
type ViewState = {
  /** The IDs of the nodes that were opened on the way here. */
  trail?: string[];
  /** For the map, the node that was open before it. */
  cameFrom?: string;
};

export function useViewState(): ViewState {
  return (useLocation().state as ViewState | null) ?? {};
}

/** The trail for opening `next` from `current`. Going back shortens it. */
export function extendTrail(
  trail: string[],
  current: string,
  next: string,
): string[] {
  const path = [...trail, current];
  const visited = path.indexOf(next);
  return visited < 0 ? path : path.slice(0, visited);
}

/** The way back through the nodes that led to this view. */
export const Crumbs = ({
  trail,
  current,
  cameFrom,
  snapshot,
}: {
  trail: string[];
  current: string;
  /** The node to return the focus to on the map. */
  cameFrom?: string;
  snapshot: Snapshot;
}) => {
  const root = useRouteRef(rootRouteRef)().replace(/\/$/, '');
  return (
    <Breadcrumbs aria-label="Breadcrumb" maxItems={6}>
      <Link to={root || '/'} state={{ cameFrom }}>
        Map
      </Link>
      {trail.flatMap((id, i) => {
        const node = snapshot.nodes.find(n => n.id === id);
        if (!node) return []; // A refresh can remove it.
        return (
          <Link
            key={id}
            to={`${root}/?${new URLSearchParams({ node: id })}`}
            state={{ trail: trail.slice(0, i) }}
          >
            {nodeLabel(node)}
          </Link>
        );
      })}
      <span aria-current="page">{current}</span>
    </Breadcrumbs>
  );
};
