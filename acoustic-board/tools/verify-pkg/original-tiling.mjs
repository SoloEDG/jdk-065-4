// ../src/shared/geometry.ts
var PHI = (1 + Math.sqrt(5)) / 2;
var mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// ../src/features/tiles/lib/subdivide.ts
function subdivide(tile) {
  const [a, b, c] = tile.points;
  const data = tile.kind === "slender" ? (() => {
    const p = mix(a, b, 1 / PHI);
    return [
      { kind: "slender", points: [c, p, b] },
      { kind: "broad", points: [p, c, a] }
    ];
  })() : (() => {
    const q = mix(b, a, 1 / PHI), r = mix(b, c, 1 / PHI);
    return [
      { kind: "broad", points: [r, c, a] },
      { kind: "broad", points: [q, r, b] },
      { kind: "slender", points: [r, q, a] }
    ];
  })();
  return data.map((part, i) => ({ ...part, id: tile.id + "." + i, parent: tile.id, depth: tile.depth + 1 }));
}

// ../src/features/growth/model/seed.ts
function makeTiling(generation) {
  let tiles = Array.from({ length: 10 }, (_, i) => {
    let b = { x: Math.cos((2 * i - 1) * Math.PI / 10), y: Math.sin((2 * i - 1) * Math.PI / 10) };
    let c = { x: Math.cos((2 * i + 1) * Math.PI / 10), y: Math.sin((2 * i + 1) * Math.PI / 10) };
    if (i % 2 === 0) [b, c] = [c, b];
    return { id: "r" + i, kind: "slender", points: [{ x: 0, y: 0 }, b, c], parent: null, depth: 0 };
  });
  for (let d = 0; d < generation; d++) tiles = tiles.flatMap(subdivide);
  return tiles;
}
export {
  makeTiling
};
