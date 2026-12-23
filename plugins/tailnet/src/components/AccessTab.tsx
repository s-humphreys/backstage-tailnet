import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import IconButton from '@material-ui/core/IconButton';
import TextField from '@material-ui/core/TextField';
import SwapIcon from '@material-ui/icons/SwapHoriz';
import Autocomplete from '@material-ui/lab/Autocomplete';
import {
  conditionLabel,
  findAccess,
  formatPorts,
  groupNodes,
  nodeLabel,
} from '../graph';
import { Snapshot, TailnetNode } from '../types';
import { Crumbs, useViewState } from './Crumbs';
import { useStyles } from './styles';

type Option = { node: TailnetNode; group: string };

const canStart = (n: TailnetNode) =>
  ['device', 'subnet', 'user'].includes(n.kind) && !n.external;

/** Why there's no access, without claiming more than the data says. */
function reason(from: TailnetNode, to: TailnetNode): string {
  const kept = [from, to].flatMap(n => {
    if (n.pending)
      return `${nodeLabel(
        n,
      )} is waiting for approval, so it has no access yet.`;
    if (n.locked)
      return `${nodeLabel(
        n,
      )} is locked out by Tailnet Lock, so it has no access.`;
    return [];
  });
  if (kept.length) return kept.join(' ');
  return to.kind === 'device'
    ? `No rule allows it, or ${nodeLabel(to)} blocks incoming connections.`
    : 'No rule allows it.';
}

const Picker = ({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option[];
  value?: TailnetNode;
  onChange(id: string): void;
}) => {
  const byId = new Map(options.map(o => [o.node.id, o]));
  return (
    <Autocomplete
      // By ID, because a refresh replaces the nodes, and a new value would
      // undo what is being typed.
      options={[...byId.keys()]}
      value={value?.id ?? null}
      groupBy={id => byId.get(id)?.group ?? ''}
      getOptionLabel={id => {
        const option = byId.get(id);
        return option ? nodeLabel(option.node) : id;
      }}
      onChange={(_, id) => onChange(id ?? '')}
      renderInput={params => (
        <TextField {...params} label={label} variant="outlined" />
      )}
    />
  );
};

const Answer = ({
  from,
  to,
  snapshot,
}: {
  from?: TailnetNode;
  to?: TailnetNode;
  snapshot: Snapshot;
}) => {
  const classes = useStyles();
  if (!from || !to) {
    return <>Pick a source and a destination to see what is allowed.</>;
  }
  if (from === to) return <>Pick two different ends.</>;

  const access = findAccess(from.id, to.id, snapshot);
  const caveat = snapshot.warnings.length > 0 && (
    <p>Some rules couldn't be read, so this may be incomplete.</p>
  );
  if (!access) {
    return (
      <>
        <h2 className={classes.answerTitle}>
          {nodeLabel(from)} can't reach {nodeLabel(to)}
        </h2>
        {reason(from, to)}
        {caveat}
      </>
    );
  }
  const condition = conditionLabel(access.ports);
  const all = condition === 'Conditional';
  return (
    <>
      <h2 className={classes.answerTitle}>
        {nodeLabel(from)} {all ? 'may be able to' : 'can'} reach {nodeLabel(to)}
      </h2>
      {formatPorts(access.ports)}
      {condition && (
        <p className={classes.muted}>
          {all ? 'This access is' : 'Some of this access is'} conditional. It
          also depends on something the policy can't show here: the device's
          posture, its route, or whether the machine is shared.
        </p>
      )}
      {caveat}
      <ul className={classes.rows}>
        {snapshot.rules
          .map(rule => ({
            rule,
            ports: access.ports.filter(p => p.ruleId === rule.id),
          }))
          .filter(({ ports }) => ports.length)
          .map(({ rule, ports }) => (
            <li key={rule.id} className={classes.rule}>
              <header>
                <span className={classes.tag}>{formatPorts(ports)}</span>
                {conditionLabel(ports) && (
                  <span className={classes.tag}>{conditionLabel(ports)}</span>
                )}
                <span className={classes.muted}>
                  {rule.line > 0 && `Line ${rule.line}, `}
                  {rule.id}
                </span>
              </header>
              <pre>{rule.text}</pre>
            </li>
          ))}
      </ul>
    </>
  );
};

export const AccessTab = ({ snapshot }: { snapshot: Snapshot }) => {
  const classes = useStyles();
  const [params, setParams] = useSearchParams();
  const { trail = [] } = useViewState();
  const options = useMemo(
    () =>
      groupNodes(snapshot.nodes).flatMap(g =>
        g.nodes.map(node => ({ node, group: g.title })),
      ),
    [snapshot],
  );
  const sources = options.filter(o => canStart(o.node));
  const destinations = options.filter(o => o.node.kind !== 'user');
  const pick = (list: Option[], id: string | null) =>
    list.find(o => o.node.id === id)?.node;

  const from = pick(sources, params.get('from'));
  const to = pick(destinations, params.get('to'));
  const choose = (ends: { from?: string; to?: string }) =>
    setParams(
      { from: from?.id ?? '', to: to?.id ?? '', ...ends },
      { state: { trail } },
    );

  return (
    <>
      {trail.length > 0 && (
        <Crumbs
          trail={trail}
          current="Access"
          cameFrom={trail[trail.length - 1]}
          snapshot={snapshot}
        />
      )}
      <div className={classes.pickers}>
        <Picker
          label="From"
          options={sources}
          value={from}
          onChange={id => choose({ from: id })}
        />
        <IconButton
          aria-label="Swap"
          disabled={!from || !to || !canStart(to) || from.kind === 'user'}
          onClick={() => choose({ from: to?.id, to: from?.id })}
        >
          <SwapIcon />
        </IconButton>
        <Picker
          label="To"
          options={destinations}
          value={to}
          onChange={id => choose({ to: id })}
        />
      </div>
      <div className={classes.answer} role="status">
        <Answer from={from} to={to} snapshot={snapshot} />
      </div>
    </>
  );
};
