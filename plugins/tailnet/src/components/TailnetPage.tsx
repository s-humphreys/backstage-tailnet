import { useCallback, useEffect, useReducer, useState } from 'react';
import useAsyncRetry from 'react-use/lib/useAsyncRetry';
import useInterval from 'react-use/lib/useInterval';
import IconButton from '@material-ui/core/IconButton';
import Tooltip from '@material-ui/core/Tooltip';
import RefreshIcon from '@material-ui/icons/Refresh';
import WarningIcon from '@material-ui/icons/ReportProblemOutlined';
import {
  Header,
  Page,
  Progress,
  ResponseErrorPanel,
  TabbedLayout,
} from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import { tailnetApiRef } from '../api';
import { Snapshot } from '../types';
import { AccessTab } from './AccessTab';
import { MapTab } from './MapTab';
import { ago } from './NodeStatus';
import { useStyles } from './styles';

/** tailnet-api keeps its data for a minute, so asking more often is no use. */
const REFRESH_EVERY = 60_000;

const formatTime = (time: string) =>
  new Date(time).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

const Notices = ({
  snapshot,
  error,
}: {
  snapshot: Snapshot;
  error?: Error;
}) => {
  const classes = useStyles();
  let old: string | undefined;
  if (error) old = `Couldn't refresh: ${error.message}`;
  else if (snapshot.stale)
    old = snapshot.error ?? "Tailscale couldn't be reached";
  return (
    <>
      {old && (
        <div className={classes.notice}>
          <WarningIcon aria-hidden />
          <div>
            {old}. This is from {formatTime(snapshot.generatedAt)}.
          </div>
        </div>
      )}
      {snapshot.warnings.length > 0 && (
        <div className={classes.notice}>
          <WarningIcon aria-hidden />
          <div>
            Some of the policy couldn't be read, so what's here may be wrong.
            <ul>
              {snapshot.warnings.map(w => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
};

const Updated = ({ at }: { at: string }) => {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useInterval(tick, 10_000);
  return <span title={formatTime(at)}>Updated {ago(at)}</span>;
};

/** In the header, so its styles are made with the header's colors. */
const HeaderActions = ({
  updatedAt,
  refresh,
}: {
  updatedAt?: string;
  refresh: () => void;
}) => {
  const classes = useStyles();
  return (
    <div className={classes.headerActions}>
      {updatedAt && <Updated at={updatedAt} />}
      {/* Never disabled, as that would drop the focus at every refresh. */}
      <Tooltip title="Refresh">
        <IconButton color="inherit" aria-label="Refresh" onClick={refresh}>
          <RefreshIcon />
        </IconButton>
      </Tooltip>
    </div>
  );
};

/** Refreshes while the page is visible, and when it is shown again. */
function useAutoRefresh(refresh: () => void) {
  const refreshIfVisible = useCallback(() => {
    if (document.visibilityState === 'visible') refresh();
  }, [refresh]);
  useInterval(refreshIfVisible, REFRESH_EVERY);
  useEffect(() => {
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () =>
      document.removeEventListener('visibilitychange', refreshIfVisible);
  }, [refreshIfVisible]);
}

export const TailnetPage = () => {
  const classes = useStyles();
  const api = useApi(tailnetApiRef);
  // Kept apart from the request, so that a failed refresh doesn't lose it.
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const { error, retry } = useAsyncRetry(
    async () => setSnapshot(await api.getSnapshot()),
    [api],
  );
  useAutoRefresh(retry);

  const tab = (content: (snapshot: Snapshot) => JSX.Element) => {
    if (!snapshot) {
      return error ? <ResponseErrorPanel error={error} /> : <Progress />;
    }
    return (
      <div className={classes.page}>
        <Notices snapshot={snapshot} error={error} />
        {content(snapshot)}
      </div>
    );
  };

  return (
    <Page themeId="tool">
      <Header
        title="Tailnet"
        subtitle="What's on the network, and what can reach what"
      >
        <HeaderActions updatedAt={snapshot?.generatedAt} refresh={retry} />
      </Header>
      <TabbedLayout>
        <TabbedLayout.Route path="/" title="Map">
          {tab(s => (
            <MapTab snapshot={s} />
          ))}
        </TabbedLayout.Route>
        <TabbedLayout.Route path="/access" title="Access">
          {tab(s => (
            <AccessTab snapshot={s} />
          ))}
        </TabbedLayout.Route>
      </TabbedLayout>
    </Page>
  );
};
