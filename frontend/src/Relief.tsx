import { Box } from "@chakra-ui/react";

const WIDTH = 1600;
const HEIGHT = 900;

/** Seeded generator, so the mountains are the same on every visit. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function ridgePath(seed: number, base: number, amplitude: number, peaks: number): string {
  const random = createRandom(seed);
  // Alternate valleys and summits, then roughen the slopes between them.
  let heights = Array.from({ length: peaks * 2 + 1 }, (_, index) => (index % 2 === 0 ? 1 : -1) * amplitude * (0.35 + 0.65 * random()));
  let spread = amplitude * 0.45;
  while (heights.length < 160) {
    const next: number[] = [];
    heights.forEach((height, index) => {
      next.push(height);
      if (index < heights.length - 1) next.push((height + heights[index + 1]) / 2 + (random() - 0.5) * spread);
    });
    heights = next;
    spread *= 0.52;
  }
  const step = WIDTH / (heights.length - 1);
  const points = heights.map((height, index) => `L${(index * step).toFixed(1)} ${(base + height).toFixed(1)}`);
  return `M0 ${HEIGHT}${points.join("")}L${WIDTH} ${HEIGHT}Z`;
}

const ridges = [
  { color: "ridge.far", path: ridgePath(48271, 330, 150, 4) },
  { color: "ridge.middle", path: ridgePath(1093, 480, 120, 5) },
  { color: "ridge.near", path: ridgePath(7717, 625, 95, 4) },
  { color: "ridge.front", path: ridgePath(30011, 765, 60, 6) },
];

/** The Atlas range drawn behind every screen. */
export function Relief() {
  return (
    <Box asChild position="fixed" inset="0" w="100%" h="100%" pointerEvents="none" aria-hidden="true">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMax slice">
        {ridges.map((ridge) => <Box asChild key={ridge.color} fill={ridge.color}><path d={ridge.path} /></Box>)}
      </svg>
    </Box>
  );
}
