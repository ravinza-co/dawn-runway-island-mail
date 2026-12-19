// Dawn Runway — the island mail course.
// Eight glowing target rings loop the island: east off the runway,
// past the lighthouse and village, over the north hills, down the
// west coast and back along the south shore for a runway 09 landing.
// Positions are metres east/north of the island centre; altFt is the
// ring centre altitude. The pure flight model imports this data.

export const RUNWAY = {
  centreY: -600,        // runway centreline, metres north of centre
  halfLength: 650,      // threshold to threshold is 1,300 m
  halfWidth: 34,
  headingDeg: 90,       // runway 09, take off and land heading east
  elevationFt: 35,
};

export const RINGS = [
  { n: 1, x: 1150, y: -600, altFt: 650, radiusM: 150, label: 'East Shore' },
  { n: 2, x: 1950, y: 250, altFt: 900, radiusM: 150, label: 'Lighthouse Turn' },
  { n: 3, x: 1250, y: 1150, altFt: 1100, radiusM: 150, label: 'Village Climb' },
  { n: 4, x: 0, y: 1450, altFt: 1050, radiusM: 160, label: 'North Hills' },
  { n: 5, x: -1350, y: 950, altFt: 900, radiusM: 150, label: 'Pine Ridge' },
  { n: 6, x: -1950, y: -100, altFt: 800, radiusM: 150, label: 'West Coast' },
  { n: 7, x: -1250, y: -1150, altFt: 700, radiusM: 150, label: 'South Shore' },
  { n: 8, x: -150, y: -1500, altFt: 600, radiusM: 160, label: 'Mail Drop' },
];

export const LANDMARKS = {
  village: { x: 720, y: 480 },
  lighthouse: { x: 1680, y: 980 },
  harbour: { x: 1500, y: -1050 },
  hills: { x: -250, y: 1150 },
};

// The next unthreaded ring, or null when the course is complete.
export function nextRing(state) {
  return RINGS.find((ring) => !state.ringsPassed[ring.n - 1]) || null;
}

export function ringsDone(state) {
  return state.ringsPassed.filter(Boolean).length;
}

// Compass bearing from the aircraft to a world point, degrees 0-359.
export function bearingTo(state, point) {
  const dx = point.x - state.x;
  const dy = point.y - state.y;
  const deg = Math.atan2(dx, dy) * 180 / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function distanceTo(state, point) {
  return Math.hypot(point.x - state.x, point.y - state.y);
}
