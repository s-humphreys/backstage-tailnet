import { alpha, makeStyles, Theme } from '@material-ui/core/styles';
import { BackstagePalette, PageTheme } from '@backstage/theme';
import { GROUP_WIDTH, MAP_HEIGHT } from './ringLayout';

type TailnetTheme = Theme & { palette: BackstagePalette; page?: PageTheme };

export const ROW_HEIGHT = 64;

/** Everything is drawn from the portal's own theme, so it fits any of them. */
export const useStyles = makeStyles<TailnetTheme>(theme => {
  const accent = theme.palette.secondary.main;
  const line = theme.palette.border ?? theme.palette.divider;
  const muted = theme.palette.text.secondary;
  const card = {
    background: theme.palette.background.paper,
    border: `1px solid ${line}`,
    borderRadius: 16,
  };
  const plainButton = {
    font: 'inherit',
    color: 'inherit',
    textAlign: 'left' as const,
    cursor: 'pointer',
    '&:focus-visible': { outline: `2px solid ${accent}`, outlineOffset: 2 },
  };
  const ellipsis = {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  };
  const fast = '160ms ease';

  return {
    '@keyframes flow': { to: { strokeDashoffset: -40 } },
    '@keyframes appear': {
      from: { opacity: 0, transform: 'translateY(6px)' },
      to: { opacity: 1, transform: 'none' },
    },
    page: {
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(3),
      width: '100%',
      maxWidth: 1400,
      margin: '0 auto',
    },
    appear: {
      animation: '$appear 220ms ease both',
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
    },
    noOutline: { outline: 0 },
    muted: { color: muted },
    ellipsis,
    headerActions: {
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1),
      color: theme.page?.fontColor,
      // Level with the title, when there's no room beside it.
      [theme.breakpoints.down('xs')]: { marginLeft: theme.spacing(2) },
    },

    // Numbers at the top
    stats: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
      gap: theme.spacing(2),
    },
    stat: {
      ...card,
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(2),
      padding: theme.spacing(2, 2.5),
    },
    statValue: { fontSize: 28, lineHeight: 1.1, fontWeight: 500 },
    statLabel: { color: muted, fontSize: 15 },

    icon: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      width: 36,
      height: 36,
      borderRadius: 12,
      color: theme.palette.primary.main,
      background: alpha(accent, 0.12),
      '& svg': { fontSize: 20 },
    },

    // Messages
    notice: {
      display: 'flex',
      gap: theme.spacing(1.5),
      padding: theme.spacing(1.5, 2),
      borderRadius: 12,
      background: alpha(accent, 0.1),
      border: `1px solid ${alpha(accent, 0.4)}`,
      overflowWrap: 'anywhere',
      '& svg': { color: theme.palette.primary.main },
      '& ul': { margin: 0, paddingLeft: theme.spacing(2.5) },
    },

    // Map of groups
    map: {
      ...card,
      position: 'relative',
      height: MAP_HEIGHT,
      overflow: 'hidden',
      backgroundImage: `radial-gradient(${alpha(
        theme.palette.text.primary,
        0.09,
      )} 1px, transparent 1px)`,
      backgroundSize: '22px 22px',
    },
    mapWrapped: {
      height: 'auto',
      display: 'flex',
      flexWrap: 'wrap',
      gap: theme.spacing(1),
      padding: theme.spacing(2),
      '& > button': { position: 'static', transform: 'none' },
    },
    mapLines: {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
    },
    line: {
      fill: 'none',
      stroke: alpha(theme.palette.text.primary, 0.22),
      strokeWidth: 1.5,
      vectorEffect: 'non-scaling-stroke',
      transition: `stroke ${fast}, opacity ${fast}`,
    },
    lineActive: {
      stroke: accent,
      strokeWidth: 2,
    },
    lineConditional: { strokeDasharray: '6 4' },
    arrow: { fill: alpha(theme.palette.text.primary, 0.45) },
    arrowActive: { fill: accent },
    lineFaded: { opacity: 0.25 },
    // Dots that travel from source to destination. Each is a dash of no length
    // with round ends. They aren't traffic, only the direction of the access.
    flow: {
      fill: 'none',
      stroke: alpha(theme.palette.text.primary, 0.4),
      strokeWidth: 4,
      strokeLinecap: 'round',
      strokeDasharray: '0 40',
      vectorEffect: 'non-scaling-stroke',
      animation: '$flow 1400ms linear infinite',
      '@media (prefers-reduced-motion: reduce)': { display: 'none' },
    },
    flowActive: { stroke: accent, strokeWidth: 6 },
    group: {
      ...plainButton,
      ...card,
      position: 'absolute',
      transform: 'translate(-50%, -50%)',
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1),
      maxWidth: GROUP_WIDTH,
      padding: theme.spacing(0.75, 2, 0.75, 0.75),
      borderRadius: 50,
      transition: `border-color ${fast}, box-shadow ${fast}, opacity ${fast}`,
      '&:hover, &[aria-pressed="true"]': {
        borderColor: accent,
        boxShadow: `0 6px 20px ${alpha(accent, 0.22)}`,
      },
    },
    groupIcon: { borderRadius: '50%' },
    faded: { opacity: 0.45 },
    count: { color: muted, fontVariantNumeric: 'tabular-nums' },

    // Search and node cards
    search: {
      width: '100%',
      maxWidth: 480,
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1),
      padding: theme.spacing(0.75, 2),
      borderRadius: 50,
      border: `1px solid ${line}`,
      background: theme.palette.background.paper,
      transition: `border-color ${fast}, box-shadow ${fast}`,
      '&:focus-within': {
        borderColor: accent,
        boxShadow: `0 0 0 3px ${alpha(accent, 0.2)}`,
      },
      '& input': {
        flex: 1,
        minWidth: 0,
        border: 0,
        outline: 0,
        font: 'inherit',
        color: 'inherit',
        background: 'transparent',
        '&::placeholder': { color: muted, opacity: 1 },
      },
    },
    sectionTitle: {
      display: 'flex',
      alignItems: 'baseline',
      gap: theme.spacing(1),
      margin: theme.spacing(0, 0, 1.5),
      fontSize: 19,
      fontWeight: 500,
    },
    cards: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))',
      gap: theme.spacing(1.5),
    },
    node: {
      ...plainButton,
      ...card,
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1.5),
      minWidth: 0,
      padding: theme.spacing(1.5),
      transition: `border-color ${fast}, box-shadow ${fast}, transform ${fast}`,
      '&:hover': {
        borderColor: accent,
        boxShadow: `0 6px 20px ${alpha(accent, 0.16)}`,
        transform: 'translateY(-2px)',
      },
      '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
    },
    nodeText: { minWidth: 0, flex: 1 },
    nodeName: { ...ellipsis, fontWeight: 500 },
    nodeMeta: { ...ellipsis, color: muted, fontSize: 14 },
    dot: {
      display: 'inline-block',
      width: 8,
      height: 8,
      marginRight: 6,
      borderRadius: '50%',
      border: `1.5px solid ${muted}`,
    },
    dotOnline: {
      borderColor: theme.palette.status.ok,
      background: theme.palette.status.ok,
      boxShadow: `0 0 0 3px ${alpha(theme.palette.status.ok, 0.18)}`,
    },

    // One node and what is around it
    focus: {
      display: 'grid',
      gridTemplateColumns:
        'minmax(0, 1fr) 88px minmax(260px, 320px) 88px minmax(0, 1fr)',
      gridTemplateAreas: '"in inLines node outLines out"',
      [theme.breakpoints.down('md')]: {
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateAreas: '"node" "in" "out"',
        gap: theme.spacing(3),
      },
    },
    sideTitle: { height: 40, margin: 0, fontSize: 17, fontWeight: 500 },
    lines: {
      marginTop: 40,
      width: '100%',
      [theme.breakpoints.down('md')]: { display: 'none' },
    },
    rows: { listStyle: 'none', margin: 0, padding: 0 },
    row: {
      ...card,
      display: 'flex',
      alignItems: 'center',
      height: ROW_HEIGHT - 8,
      marginBottom: 8,
      paddingRight: theme.spacing(1.5),
      transition: `border-color ${fast}`,
      '&:hover': { borderColor: accent },
    },
    rowButton: {
      ...plainButton,
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1.5),
      flex: 1,
      minWidth: 0,
      height: '100%',
      padding: theme.spacing(0, 1, 0, 1.25),
      border: 0,
      borderRadius: 16,
      background: 'transparent',
    },
    ports: {
      ...ellipsis,
      display: 'block',
      color: muted,
      fontSize: 14,
      fontVariantNumeric: 'tabular-nums',
    },
    tag: {
      display: 'inline-block',
      flexShrink: 0,
      padding: '1px 10px',
      borderRadius: 50,
      fontSize: 13,
      color: theme.palette.text.primary,
      background: alpha(accent, 0.14),
    },
    none: {
      display: 'flex',
      alignItems: 'center',
      height: ROW_HEIGHT - 8,
      padding: theme.spacing(0, 2),
      borderRadius: 16,
      border: `1px dashed ${line}`,
      color: muted,
    },
    details: {
      ...card,
      gridArea: 'node',
      alignSelf: 'start',
      padding: theme.spacing(2.5),
      borderColor: accent,
      boxShadow: `0 10px 32px ${alpha(accent, 0.18)}`,
      overflowWrap: 'anywhere',
      '& h2': {
        margin: 0,
        fontSize: 24,
        fontWeight: 500,
        lineHeight: 1.2,
        outline: 0,
      },
      '& dl': { margin: theme.spacing(2, 0) },
      '& dt': { color: muted, fontSize: 14 },
      '& dd': { margin: theme.spacing(0, 0, 1) },
    },
    detailsHead: {
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1.5),
    },

    // Access between two nodes
    pickers: {
      ...card,
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
      alignItems: 'center',
      gap: theme.spacing(2),
      padding: theme.spacing(3),
      [theme.breakpoints.down('xs')]: {
        gridTemplateColumns: 'minmax(0, 1fr)',
        justifyItems: 'stretch',
        '& > button': { justifySelf: 'center' },
      },
    },
    answer: { ...card, padding: theme.spacing(3) },
    answerTitle: {
      margin: theme.spacing(0, 0, 1),
      fontSize: 24,
      fontWeight: 500,
      overflowWrap: 'anywhere',
    },
    rule: {
      marginTop: theme.spacing(2),
      paddingTop: theme.spacing(2),
      borderTop: `1px solid ${line}`,
      '& header': {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: theme.spacing(1),
      },
      '& pre': {
        margin: theme.spacing(1, 0, 0),
        padding: theme.spacing(1.5, 2),
        borderRadius: 12,
        background: alpha(theme.palette.text.primary, 0.05),
        fontSize: 13,
        whiteSpace: 'pre-wrap',
        tabSize: 4,
        overflowWrap: 'anywhere',
      },
    },
  };
});
