export const MAP_HEIGHT = 400;
export const GROUP_WIDTH = 200;
const GROUP_HEIGHT = 50;
const GAP = 8;

/** Roughly how wide a group is drawn: its icon, padding and count, and title. */
const widthOf = (title: string) => Math.min(GROUP_WIDTH, 90 + title.length * 7);

/**
 * Places groups around an ellipse, in pixels. Gives nothing if they would
 * overlap or not fit.
 */
export function ringLayout(
  titles: string[],
  width: number,
): { x: number; y: number }[] | undefined {
  if (width < 600) return undefined;
  const middle = { x: width / 2, y: MAP_HEIGHT / 2 };
  if (titles.length === 1) return [middle];

  const widths = titles.map(widthOf);
  const radius = {
    x: middle.x - GROUP_WIDTH / 2 - GAP,
    y: middle.y - GROUP_HEIGHT / 2 - 2 * GAP,
  };
  const places = titles.map((_, i) => {
    const angle = (i / titles.length) * 2 * Math.PI - Math.PI / 2;
    return {
      x: middle.x + radius.x * Math.cos(angle),
      y: middle.y + radius.y * Math.sin(angle),
    };
  });
  const overlap = places.some((a, i) =>
    places.some(
      (b, j) =>
        i < j &&
        Math.abs(a.x - b.x) < (widths[i] + widths[j]) / 2 + GAP &&
        Math.abs(a.y - b.y) < GROUP_HEIGHT + GAP,
    ),
  );
  return overlap ? undefined : places;
}
