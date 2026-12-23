import { ringLayout } from './ringLayout';

const tags = (count: number, length = 10) =>
  Array.from({ length: count }, () => 'x'.repeat(length));

describe('ringLayout', () => {
  it('keeps every group inside the map', () => {
    const places = ringLayout(tags(8), 1100)!;
    expect(places).toHaveLength(8);
    for (const { x, y } of places) {
      expect(x).toBeGreaterThanOrEqual(100);
      expect(x).toBeLessThanOrEqual(1000);
      expect(y).toBeGreaterThanOrEqual(25);
      expect(y).toBeLessThanOrEqual(375);
    }
  });

  it('puts a single group in the middle', () => {
    expect(ringLayout(['a'], 1000)).toEqual([{ x: 500, y: 200 }]);
  });

  it('gives up when groups would overlap', () => {
    expect(ringLayout(tags(12), 1100)).toBeDefined();
    expect(ringLayout(tags(30), 1100)).toBeUndefined();
    expect(ringLayout(tags(12, 40), 700)).toBeUndefined();
    expect(ringLayout(tags(2), 360)).toBeUndefined();
  });
});
