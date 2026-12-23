import {
  createApiRef,
  DiscoveryApi,
  FetchApi,
} from '@backstage/core-plugin-api';
import { ResponseError } from '@backstage/errors';
import { Snapshot } from './types';

export interface TailnetApi {
  getSnapshot(): Promise<Snapshot>;
}

export const tailnetApiRef = createApiRef<TailnetApi>({
  id: 'plugin.tailnet.service',
});

/** Reads tailnet-api through Backstage's proxy, at `/tailnet`. */
export class TailnetClient implements TailnetApi {
  constructor(
    private readonly deps: { discoveryApi: DiscoveryApi; fetchApi: FetchApi },
  ) {}

  async getSnapshot(): Promise<Snapshot> {
    const proxy = await this.deps.discoveryApi.getBaseUrl('proxy');
    const response = await this.deps.fetchApi.fetch(
      `${proxy}/tailnet/v1/snapshot`,
    );
    if (!response.ok) {
      throw await ResponseError.fromResponse(response);
    }
    return response.json();
  }
}
