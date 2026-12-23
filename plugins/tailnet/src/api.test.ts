import { TailnetClient } from './api';
import { snapshot } from './__testUtils__/fixtures';

const setup = (response: Partial<Response>) => {
  const fetch = jest.fn().mockResolvedValue(response);
  const client = new TailnetClient({
    discoveryApi: { getBaseUrl: async id => `http://backstage/api/${id}` },
    fetchApi: { fetch },
  });
  return { client, fetch };
};

describe('TailnetClient', () => {
  it('gets the snapshot through the proxy', async () => {
    const want = snapshot();
    const { client, fetch } = setup({ ok: true, json: async () => want });
    await expect(client.getSnapshot()).resolves.toEqual(want);
    expect(fetch).toHaveBeenCalledWith(
      'http://backstage/api/proxy/tailnet/v1/snapshot',
    );
  });

  it('throws a ResponseError when the service fails', async () => {
    const { client } = setup({
      ok: false,
      status: 502,
      statusText: 'Bad Gateway',
      headers: new Headers(),
      text: async () => '',
    });
    await expect(client.getSnapshot()).rejects.toMatchObject({
      name: 'ResponseError',
    });
  });
});
