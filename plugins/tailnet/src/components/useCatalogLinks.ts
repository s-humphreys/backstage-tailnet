import useAsync from 'react-use/lib/useAsync';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  entityRouteParams,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';

function hostname(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

/**
 * Finds catalog pages by hostname. An entity has a hostname if one of its links
 * does. The page is fine without them, so a failure only means no links.
 */
export function useCatalogLinks(): Map<string, string> {
  const catalog = useApi(catalogApiRef);
  const entityRoute = useRouteRef(entityRouteRef);
  const { value } = useAsync(
    () =>
      catalog.getEntities({
        filter: { kind: ['Component', 'Resource', 'API'] },
        fields: [
          'kind',
          'metadata.name',
          'metadata.namespace',
          'metadata.links',
        ],
      }),
    [catalog],
  );
  const links = new Map<string, string>();
  for (const entity of value?.items ?? []) {
    for (const link of entity.metadata.links ?? []) {
      const host = hostname(link.url);
      if (host && !links.has(host)) {
        links.set(host, entityRoute(entityRouteParams(entity)));
      }
    }
  }
  return links;
}
