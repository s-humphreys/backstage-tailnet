import { Fragment, useId, useState } from 'react';
import useMeasure from 'react-use/lib/useMeasure';
import { Group, GroupEdge } from '../graph';
import { NodeIcon } from './NodeIcon';
import { MAP_HEIGHT, ringLayout } from './ringLayout';
import { useStyles } from './styles';

type Point = { x: number; y: number };

/** With more lines than this, only the picked ones move. */
const MAX_MOVING = 40;

/** A bent line in two parts, so that an arrowhead can sit where they meet. */
function curve(a: Point, b: Point, middle: Point): string {
  // Bent towards the middle of the map, so that lines don't cross groups.
  const bend = (axis: 'x' | 'y') =>
    middle[axis] + ((a[axis] + b[axis]) / 2 - middle[axis]) * 0.3;
  const c = { x: bend('x'), y: bend('y') };
  const along = (p: Point, q: Point, t = 0.6) => ({
    x: p.x + (q.x - p.x) * t,
    y: p.y + (q.y - p.y) * t,
  });
  const before = along(a, c);
  const after = along(c, b);
  const at = along(before, after);
  const pair = (p: Point) => `${p.x} ${p.y}`;
  return `M${pair(a)} Q${pair(before)} ${pair(at)} Q${pair(after)} ${pair(b)}`;
}

const names = (groups: Group[]) =>
  new Intl.ListFormat('en').format(groups.map(g => g.title));

function summary(active: Group, groups: Group[], edges: GroupEdge[]): string {
  const ends = (end: 'from' | 'to', conditional: boolean) => {
    const other = end === 'from' ? 'to' : 'from';
    return groups.filter(g =>
      edges.some(
        e =>
          e[end] === active.id &&
          e[other] === g.id &&
          e.conditional === conditional,
      ),
    );
  };
  const { title } = active;
  const say = (text: string, found: Group[]) =>
    found.length ? [`${text} ${names(found)}.`] : [];
  const out = [
    ...say(`${title} can reach`, ends('from', false)),
    ...say(`${title} may be able to reach`, ends('from', true)),
  ];
  const back = [
    ...say('It can be reached by', ends('to', false)),
    ...say('It may be reachable by', ends('to', true)),
  ];
  return [
    ...(out.length ? out : [`${title} can't reach any other group.`]),
    ...(back.length ? back : ['Nothing else can reach it.']),
  ].join(' ');
}

/** What can reach what, between groups. Arrows point at what can be reached. */
export const GroupMap = ({
  groups,
  edges,
  selected,
  onSelect,
}: {
  groups: Group[];
  edges: GroupEdge[];
  selected?: string;
  onSelect(id: string | undefined): void;
}) => {
  const classes = useStyles();
  const [hovered, setHovered] = useState<string>();
  const active = hovered ?? selected;
  const activeGroup = groups.find(g => g.id === active);
  const arrow = useId().replace(/:/g, '');
  const [ref, { width: measured }] = useMeasure<HTMLDivElement>();
  const width = measured || 1000;
  const layout = ringLayout(
    groups.map(g => g.title),
    width,
  );
  const places = new Map(groups.map((g, i) => [g.id, layout?.[i]]));
  const touches = (e: GroupEdge) => e.from === active || e.to === active;
  const related = new Set(
    edges
      .filter(touches)
      .flatMap(e => [e.from, e.to])
      .concat(active ?? []),
  );

  return (
    <div ref={ref}>
      <div
        className={`${classes.map} ${layout ? '' : classes.mapWrapped}`}
        role="group"
        aria-label="Map of groups"
      >
        {layout && (
          <svg
            className={classes.mapLines}
            viewBox={`0 0 ${width} ${MAP_HEIGHT}`}
            aria-hidden
          >
            <defs>
              {[classes.arrow, classes.arrowActive].map((style, i) => (
                <marker
                  key={style}
                  id={`${arrow}${i}`}
                  viewBox="0 0 10 10"
                  refX="5"
                  refY="5"
                  markerWidth="10"
                  markerHeight="10"
                  markerUnits="userSpaceOnUse"
                  orient="auto"
                >
                  <path className={style} d="M0 0 L10 5 L0 10 Z" />
                </marker>
              ))}
            </defs>
            {edges.map(e => {
              let state = '';
              if (active) {
                state = touches(e) ? classes.lineActive : classes.lineFaded;
              }
              const d = curve(places.get(e.from)!, places.get(e.to)!, {
                x: width / 2,
                y: MAP_HEIGHT / 2,
              });
              const moving = active ? touches(e) : edges.length <= MAX_MOVING;
              return (
                <Fragment key={`${e.from} ${e.to}`}>
                  <path
                    data-testid="group-edge"
                    className={`${classes.line} ${state} ${
                      e.conditional ? classes.lineConditional : ''
                    }`}
                    markerMid={`url(#${arrow}${active && touches(e) ? 1 : 0})`}
                    d={d}
                  />
                  {moving && (
                    <path
                      data-testid="flow"
                      className={`${classes.flow} ${
                        active ? classes.flowActive : ''
                      }`}
                      d={d}
                    />
                  )}
                </Fragment>
              );
            })}
          </svg>
        )}
        {groups.map(g => {
          const place = places.get(g.id);
          return (
            <button
              key={g.id}
              type="button"
              aria-pressed={selected === g.id}
              className={`${classes.group} ${
                active && !related.has(g.id) ? classes.faded : ''
              }`}
              style={place && { left: place.x, top: place.y }}
              onClick={() => onSelect(selected === g.id ? undefined : g.id)}
              onMouseEnter={() => setHovered(g.id)}
              onMouseLeave={() => setHovered(undefined)}
              onFocus={() => setHovered(g.id)}
              onBlur={() => setHovered(undefined)}
            >
              <NodeIcon node={g.nodes[0]} className={classes.groupIcon} />
              <span className={classes.ellipsis}>{g.title}</span>
              <span className={classes.count}>{g.nodes.length}</span>
            </button>
          );
        })}
      </div>
      <p role="status" className={classes.muted}>
        {activeGroup
          ? summary(activeGroup, groups, edges)
          : 'Pick a group to see what it can reach, or a device below for the details.'}
        {layout &&
          edges.some(e => e.conditional) &&
          ' Dashed lines are conditional access.'}
      </p>
    </div>
  );
};
