// Dawn Runway — island painting: chase view over recognisable terrain.
// A projected ground mesh (sea, sand, patchwork fields, village, hills)
// with the marked runway, lit houses, lighthouse, trees and glowing
// target rings, plus the big mail plane centre-frame with nav lights,
// prop blur, banking wings and a ground shadow. Canvas 2D, no assets.
import { terrainHeightFt } from './flight-model.js';
import { RINGS, RUNWAY, LANDMARKS, nextRing, distanceTo } from './rings-course.js';

const W = 1280;
const H = 720;
const FOCAL = 640;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Village houses and pine trees, fixed for every flight.
const rng = seeded(20261219);
const HOUSES = Array.from({ length: 30 }, () => ({
  x: LANDMARKS.village.x + (rng() - 0.5) * 760,
  y: LANDMARKS.village.y + (rng() - 0.5) * 560,
  w: 26 + rng() * 22,
  h: 30 + rng() * 26,
  roof: ['#b5523c', '#8c4a3a', '#c96a45', '#7a5a48'][Math.floor(rng() * 4)],
}));
const TREES = Array.from({ length: 90 }, () => {
  const ang = rng() * Math.PI * 2;
  const rad = 0.35 + rng() * 0.6;
  return {
    x: Math.cos(ang) * 2400 * rad,
    y: Math.sin(ang) * 1600 * rad,
    s: 0.8 + rng() * 0.9,
  };
}).filter((tree) => Math.abs(tree.y - RUNWAY.centreY) > 130);

// Project a world point (metres east/north, altitude feet) to screen.
// Returns null behind the camera. Depth is metres ahead of the plane.
// project.polygon clips ground polygons against the near plane, so
// terrain and the runway fill the foreground instead of vanishing
// when a corner passes behind the camera.
export function makeProjector(state) {
  const head = state.headingDeg * Math.PI / 180;
  const sinH = Math.sin(head);
  const cosH = Math.cos(head);
  // Chase camera tilts down a little with altitude, so the island
  // stays in frame instead of shrinking to a strip at the bottom.
  const tilt = Math.min(55, Math.max(0, (state.altFt - 100) * 0.04));
  const horizonY = 292 + state.pitchDeg * 8 - tilt;
  const camAltM = (state.altFt + 58) * 0.3048;
  const NEAR = 30;
  const camera = (x, y, altFt) => {
    const dx = x - state.x;
    const dy = y - state.y;
    return {
      right: dx * cosH - dy * sinH,
      down: camAltM - altFt * 0.3048,
      fwd: dx * sinH + dy * cosH,
    };
  };
  const toScreen = (c) => ({
    x: W / 2 + (c.right / c.fwd) * FOCAL,
    y: horizonY + (c.down / c.fwd) * FOCAL,
    depth: c.fwd,
    scale: FOCAL / c.fwd,
  });
  const project = (x, y, altFt) => {
    const c = camera(x, y, altFt);
    return c.fwd < NEAR ? null : toScreen(c);
  };
  project.horizonY = horizonY;
  project.polygon = (points) => {
    let clipped = points.map(([x, y, altFt]) => camera(x, y, altFt));
    const out = [];
    for (let i = 0; i < clipped.length; i += 1) {
      const cur = clipped[i];
      const prev = clipped[(i + clipped.length - 1) % clipped.length];
      const curIn = cur.fwd >= NEAR;
      const prevIn = prev.fwd >= NEAR;
      if (curIn !== prevIn) {
        const f = (NEAR - prev.fwd) / (cur.fwd - prev.fwd);
        out.push({
          right: prev.right + (cur.right - prev.right) * f,
          down: prev.down + (cur.down - prev.down) * f,
          fwd: NEAR,
        });
      }
      if (curIn) out.push(cur);
    }
    clipped = out;
    return clipped.length >= 3 ? clipped.map(toScreen) : null;
  };
  return project;
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

function groundColour(x, y, h) {
  // Per-quad hash variation breaks the flat fills into living ground.
  const hash = ((Math.floor(x / 150) * 73856093) ^ (Math.floor(y / 150) * 19349663)) >>> 0;
  const vary = 0.92 + (hash % 17) / 100;
  if (h <= 2) return shade('#2e7fa8', vary);          // sea
  const airfield = Math.abs(y - RUNWAY.centreY) < 430 && Math.abs(x) < 1650;
  if (h < 48 && !airfield) return shade('#ecd9a0', vary); // sandy shore
  const villageD = Math.hypot(x - LANDMARKS.village.x, y - LANDMARKS.village.y);
  if (villageD < 430) return shade('#cbb98a', vary);  // village ground
  if (h > 440) return shade('#8a8672', vary);         // rocky hilltops
  if (h > 300) return shade('#5d7d4a', vary);         // pine slopes
  const patch = (Math.floor(x / 440) + Math.floor(y / 440)) % 3;
  return shade(['#79b657', '#8fc464', '#d9c46a'][Math.abs(patch)], vary); // fields
}

function paintSky(ctx, state, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, 430);
  grad.addColorStop(0, '#2c4470');
  grad.addColorStop(0.32, '#7a6a9e');
  grad.addColorStop(0.58, '#d98a7e');
  grad.addColorStop(0.82, '#ffb37a');
  grad.addColorStop(1, '#ffe3ae');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Fading dawn stars high in the sky, gone near the horizon glow.
  const starRng = seeded(777);
  for (let i = 0; i < 70; i += 1) {
    const sx = starRng() * W;
    const sy = starRng() * 150;
    ctx.fillStyle = `rgba(255,255,255,${0.55 - sy / 320})`;
    ctx.fillRect(sx, sy, 2, 2);
  }
  // Sun low in the east: slides across the sky as you turn.
  const rel = ((95 - state.headingDeg + 540) % 360) - 180;
  const sunX = W / 2 + rel * 9;
  if (sunX > -160 && sunX < W + 160) {
    const glow = ctx.createRadialGradient(sunX, 300, 8, sunX, 300, 230);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.25, 'rgba(255,190,110,0.55)');
    glow.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 240, 40, 480, 470);
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(sunX, 300, 34, 0, Math.PI * 2); ctx.fill();
  }
  // Dawn clouds drifting with heading parallax: shaded bellies,
  // lit tops, so they read as volume instead of flat ovals.
  for (let i = 0; i < 9; i += 1) {
    const cx = ((i * 317 - state.headingDeg * 6 + t * 3) % 1500 + 1500) % 1500 - 110;
    const cy = 52 + (i % 4) * 44;
    const puffs = [[0, 0, 46], [42, 8, 34], [-44, 10, 30], [8, -14, 30]];
    ctx.fillStyle = 'rgba(146,96,110,0.55)';
    for (const [ox, oy, r] of puffs) {
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy + 9, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,214,196,0.88)';
    for (const [ox, oy, r] of puffs) {
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,240,220,0.9)';
    for (const [ox, oy, r] of puffs) {
      ctx.beginPath();
      ctx.ellipse(cx + ox - r * 0.3, cy + oy - r * 0.22, r * 1.05, r * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // A loose skein of dawn birds crossing the glow.
  ctx.strokeStyle = 'rgba(38,34,52,0.75)';
  ctx.lineWidth = 2.4;
  const flap = Math.sin(t * 6) * 4;
  for (let i = 0; i < 7; i += 1) {
    const bx = ((i * 173 - state.headingDeg * 4 + t * 14) % 1400 + 1400) % 1400 - 60;
    const by = 120 + (i % 3) * 34 + Math.sin(t + i) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + flap);
    ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 11, by + flap);
    ctx.stroke();
  }
}

function paintTerrain(ctx, project) {
  const step = 150;
  const quads = [];
  for (let gx = -3300; gx < 3300; gx += step) {
    for (let gy = -2420; gy < 2420; gy += step) {
      const corners = project.polygon([
        [gx, gy], [gx + step, gy], [gx + step, gy + step], [gx, gy + step],
      ].map(([x, y]) => [x, y, terrainHeightFt(x, y)]));
      if (!corners) continue;
      const cx = gx + step / 2;
      const cy = gy + step / 2;
      const centre = project(cx, cy, terrainHeightFt(cx, cy));
      const depth = centre ? centre.depth
        : Math.max(...corners.map((c) => c.depth));
      if (depth > 5600) continue;
      const avgH = [[gx, gy], [gx + step, gy], [gx + step, gy + step], [gx, gy + step]]
        .reduce((sum, [x, y]) => sum + terrainHeightFt(x, y), 0) / 4;
      quads.push({ corners, depth, colour: groundColour(cx, cy, avgH), h: avgH });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const quad of quads) {
    poly(ctx, quad.corners, quad.colour);
    // Hedgerow seams between fields, only where they are big enough
    // on screen to read as detail instead of noise.
    if (quad.depth < 1700 && quad.h > 48) {
      ctx.strokeStyle = 'rgba(46,84,40,0.18)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      quad.corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
    }
  }
}

// Sun glitter on the sea: short bright dashes, denser toward the
// sunrise side, so the water stops reading as a flat blue slab.
function paintSeaGlitter(ctx, state, project, t) {
  const rng = seeded(4242);
  ctx.strokeStyle = 'rgba(255,226,170,0.75)';
  for (let i = 0; i < 260; i += 1) {
    const x = (rng() - 0.5) * 7200;
    const y = (rng() - 0.5) * 5400;
    if (terrainHeightFt(x, y) > 2) continue;
    const p = project(x, y, 0);
    if (!p || p.depth > 5200) continue;
    const w = Math.max(2, p.scale * (14 + rng() * 22));
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 1.7 + i * 1.3));
    ctx.lineWidth = Math.max(1, p.scale * 1.6);
    ctx.beginPath();
    ctx.moveTo(p.x - w / 2, p.y);
    ctx.lineTo(p.x + w / 2, p.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  void state;
}

function paintRunway(ctx, state, project, t) {
  const y0 = RUNWAY.centreY - RUNWAY.halfWidth;
  const y1 = RUNWAY.centreY + RUNWAY.halfWidth;
  const x0 = -RUNWAY.halfLength;
  const x1 = RUNWAY.halfLength;
  const slab = project.polygon([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    .map(([x, y]) => [x, y, RUNWAY.elevationFt]));
  if (!slab) return;
  poly(ctx, slab, '#3b424d');
  // Rubber touchdown streaks either side of the centreline.
  ctx.strokeStyle = 'rgba(18,20,24,0.5)';
  for (const off of [-7, 7]) {
    const a = project(x0 + 130, RUNWAY.centreY + off, RUNWAY.elevationFt);
    const b = project(x0 + 620, RUNWAY.centreY + off, RUNWAY.elevationFt);
    if (a && b) {
      ctx.lineWidth = Math.max(2, a.scale * 4);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Aiming-point bars: the two fat white blocks pilots aim between.
  for (const off of [-11, 11]) {
    const bar = project.polygon([
      [x0 + 300, RUNWAY.centreY + off - 3.5], [x0 + 400, RUNWAY.centreY + off - 3.5],
      [x0 + 400, RUNWAY.centreY + off + 3.5], [x0 + 300, RUNWAY.centreY + off + 3.5],
    ].map(([x, y]) => [x, y, RUNWAY.elevationFt]));
    if (bar) poly(ctx, bar, '#f4f6f8');
  }
  // Approach light sequencer west of the 09 threshold: a line of
  // white bars with one bright flash racing toward the runway, so
  // final approach reads instantly even behind the aircraft.
  for (let i = 0; i < 6; i += 1) {
    const ax = x0 - 70 - i * 85;
    const p = project(ax, RUNWAY.centreY, RUNWAY.elevationFt + 6);
    if (!p) continue;
    const flash = Math.floor(t * 2.2) % 6 === (5 - i);
    ctx.fillStyle = flash ? '#ffffff' : 'rgba(255,240,200,0.85)';
    ctx.shadowColor = '#ffe9a0';
    ctx.shadowBlur = flash ? 20 : 7;
    const bw = Math.max(3, p.scale * 16);
    ctx.fillRect(p.x - bw / 2, p.y - 2, bw, Math.max(2, p.scale * 2.4));
    ctx.shadowBlur = 0;
  }
  // Bright white edge lines so the strip reads at a glance.
  ctx.strokeStyle = '#ffffff';
  for (const yy of [y0 + 1.5, y1 - 1.5]) {
    const a = project(Math.max(x0, state.x - 400), yy, RUNWAY.elevationFt);
    const b = project(x1, yy, RUNWAY.elevationFt);
    if (a && b) {
      ctx.lineWidth = Math.max(2, Math.min(7, a.scale * 2.2));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Threshold piano keys at both ends.
  for (const endX of [x0 + 26, x1 - 26]) {
    for (let i = 0; i < 6; i += 1) {
      const yy = y0 + 4 + i * ((y1 - y0 - 8) / 6);
      const a = project(endX - 22, yy, RUNWAY.elevationFt);
      const b = project(endX + 22, yy + 4.5, RUNWAY.elevationFt);
      if (a && b) {
        ctx.fillStyle = '#f4f6f8';
        ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y),
          Math.max(2, Math.abs(b.x - a.x)), Math.max(1.5, Math.abs(b.y - a.y)));
      }
    }
  }
  // Centreline dashes.
  ctx.strokeStyle = '#ffffff';
  for (let x = x0 + 90; x < x1 - 60; x += 90) {
    const a = project(x, RUNWAY.centreY, RUNWAY.elevationFt);
    const b = project(x + 42, RUNWAY.centreY, RUNWAY.elevationFt);
    if (a && b) {
      ctx.lineWidth = Math.max(1.5, a.scale * 1.6);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Edge lights, lit amber at dawn.
  for (let x = x0; x <= x1; x += 108) {
    for (const yy of [y0 - 3, y1 + 3]) {
      const p = project(x, yy, RUNWAY.elevationFt + 3);
      if (!p) continue;
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.6, p.scale * 1.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // PAPI glide lights beside the 09 threshold: two white, two red.
  const papiBase = project(x0 + 150, y1 + 26, RUNWAY.elevationFt + 4);
  if (papiBase && papiBase.depth < 2600) {
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4444';
      ctx.beginPath();
      ctx.arc(papiBase.x + i * Math.max(7, papiBase.scale * 7), papiBase.y,
        Math.max(2.6, papiBase.scale * 2.4), 0, Math.PI * 2);
      ctx.fill();
    }
    if (papiBase.depth < 1700) {
      ctx.fillStyle = 'rgba(10,20,32,0.72)';
      const label = 'PAPI glide lights';
      ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
      const w = ctx.measureText(label).width + 16;
      ctx.fillRect(papiBase.x - w + 14, papiBase.y - 34, w, 24);
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(label, papiBase.x - w + 22, papiBase.y - 17);
    }
  }
  // Runway number 09 painted near the west threshold.
  const num = project(x0 + 120, RUNWAY.centreY, RUNWAY.elevationFt);
  if (num && num.depth > 90 && num.depth < 1500) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `bold ${Math.max(14, num.scale * 30)}px "Trebuchet MS", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('09', 0, 0);
    ctx.restore();
  }
  void state; void t;
}

function paintObjects(ctx, project, t) {
  const items = [];
  for (const house of HOUSES) {
    const p = project(house.x, house.y, terrainHeightFt(house.x, house.y));
    if (p && p.depth < 3800) items.push({ kind: 'house', p, house });
  }
  for (const tree of TREES) {
    const p = project(tree.x, tree.y, terrainHeightFt(tree.x, tree.y));
    if (p && p.depth < 3200) items.push({ kind: 'tree', p, tree });
  }
  const lh = LANDMARKS.lighthouse;
  const lhP = project(lh.x, lh.y, terrainHeightFt(lh.x, lh.y));
  if (lhP && lhP.depth < 5200) items.push({ kind: 'lighthouse', p: lhP });
  items.sort((a, b) => b.p.depth - a.p.depth);
  let lighthouseLabel = null;   // drawn last, never buried by houses

  for (const item of items) {
    const { p } = item;
    if (item.kind === 'tree') {
      // Layered pine: trunk, three shaded tiers, dawn-lit edge.
      const s = Math.min(36, Math.max(2, p.scale * 15 * item.tree.s));
      ctx.fillStyle = 'rgba(24,40,24,0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x + s * 0.35, p.y, s * 0.75, s * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5a4030';
      ctx.fillRect(p.x - s * 0.07, p.y - s * 0.4, s * 0.14, s * 0.4);
      const tiers = [[0.68, 0, 1.05], [0.54, 0.62, 1.62], [0.38, 1.18, 2.15]];
      for (const [halfW, base, top] of tiers) {
        ctx.fillStyle = '#2f6b3a';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * top);
        ctx.lineTo(p.x - s * halfW, p.y - s * base);
        ctx.lineTo(p.x + s * halfW, p.y - s * base);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,190,120,0.35)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * top);
        ctx.lineTo(p.x + s * halfW, p.y - s * base);
        ctx.lineTo(p.x + s * halfW * 0.35, p.y - s * base);
        ctx.closePath(); ctx.fill();
      }
    } else if (item.kind === 'house') {
      const w = Math.min(56, Math.max(3, p.scale * item.house.w));
      const h = Math.min(66, Math.max(3, p.scale * item.house.h));
      ctx.fillStyle = '#f2e4c8';
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.fillStyle = 'rgba(150,110,80,0.45)';   // shaded side wall
      ctx.fillRect(p.x + w * 0.18, p.y - h, w * 0.32, h);
      if (w > 14) {  // door under the lit windows
        ctx.fillStyle = '#6b4632';
        ctx.fillRect(p.x - w * 0.09, p.y - h * 0.42, w * 0.18, h * 0.42);
      }
      ctx.fillStyle = item.house.roof;
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - h);
      ctx.lineTo(p.x, p.y - h * 1.5);
      ctx.lineTo(p.x + w * 0.62, p.y - h);
      ctx.closePath(); ctx.fill();
      if (w > 9) {  // lit dawn windows
        ctx.fillStyle = '#ffd76a';
        ctx.fillRect(p.x - w * 0.3, p.y - h * 0.62, w * 0.2, h * 0.26);
        ctx.fillRect(p.x + w * 0.12, p.y - h * 0.62, w * 0.2, h * 0.26);
      }
    } else {
      // Lighthouse: red-white bands, lamp room, sweeping beam.
      const w = Math.max(5, p.scale * 26);
      const h = Math.max(16, p.scale * 150);
      for (let i = 0; i < 5; i += 1) {
        ctx.fillStyle = i % 2 ? '#e8e4da' : '#c73e33';
        const bandH = h / 5;
        const inset = i * w * 0.05;
        ctx.fillRect(p.x - w / 2 + inset, p.y - bandH * (i + 1),
          w - inset * 2, bandH);
      }
      ctx.fillStyle = '#26313d';
      ctx.fillRect(p.x - w * 0.42, p.y - h - w * 0.55, w * 0.84, w * 0.55);
      const lampY = p.y - h - w * 0.28;
      ctx.fillStyle = '#ffe98a';
      ctx.beginPath(); ctx.arc(p.x, lampY, Math.max(2.5, w * 0.2), 0, Math.PI * 2); ctx.fill();
      const beam = Math.sin(t * 0.9) * 0.55;
      ctx.fillStyle = 'rgba(255,238,160,0.20)';
      ctx.beginPath();
      ctx.moveTo(p.x, lampY);
      ctx.lineTo(p.x + Math.cos(beam) * w * 9, lampY + Math.sin(beam) * w * 9 - w);
      ctx.lineTo(p.x + Math.cos(beam) * w * 9, lampY + Math.sin(beam) * w * 9 + w);
      ctx.closePath(); ctx.fill();
      if (p.depth < 2400 && p.x > 80 && p.x < W - 80) {
        lighthouseLabel = { x: p.x, y: lampY };
      }
    }
  }
  if (lighthouseLabel) {
    ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
    const label = 'Lighthouse';
    const lw = ctx.measureText(label).width + 16;
    // Clamp on-screen: the label never clips at the frame edge.
    const lx = Math.min(W - lw / 2 - 6, Math.max(lw / 2 + 6, lighthouseLabel.x));
    ctx.fillStyle = 'rgba(10,20,32,0.78)';
    ctx.beginPath();
    ctx.roundRect(lx - lw / 2, lighthouseLabel.y - 44, lw, 25, 6);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.textAlign = 'center';
    ctx.fillText(label, lx, lighthouseLabel.y - 26);
    ctx.textAlign = 'left';
  }
}

function paintRings(ctx, state, project, t) {
  const target = nextRing(state);
  const drawn = RINGS
    .map((ring) => ({ ring, p: project(ring.x, ring.y, ring.altFt) }))
    .filter((entry) => entry.p && entry.p.depth < 6000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { ring, p } of drawn) {
    const done = state.ringsPassed[ring.n - 1];
    const isTarget = target && target.n === ring.n;
    const r = Math.max(7, p.scale * ring.radiusM * 0.62);
    const pulse = isTarget ? 1 + Math.sin(t * 4) * 0.05 : 1;
    if (isTarget && !done) {
      // Light pillar from the target ring down to the ground, so the
      // objective is findable from anywhere on the island.
      const foot = project(ring.x, ring.y, terrainHeightFt(ring.x, ring.y));
      if (foot) {
        const beam = ctx.createLinearGradient(0, p.y, 0, foot.y);
        beam.addColorStop(0, 'rgba(255,210,62,0.34)');
        beam.addColorStop(1, 'rgba(255,210,62,0.02)');
        ctx.fillStyle = beam;
        const bw = Math.max(3, r * 0.16);
        ctx.beginPath();
        ctx.moveTo(p.x - bw, p.y);
        ctx.lineTo(p.x + bw, p.y);
        ctx.lineTo(foot.x + bw * 2.2, foot.y);
        ctx.lineTo(foot.x - bw * 2.2, foot.y);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.save();
    ctx.globalAlpha = done ? 0.35 : 1;
    ctx.strokeStyle = done ? '#9fe8b0' : isTarget ? '#ffd23e' : '#7fd4ff';
    ctx.lineWidth = Math.max(2.5, p.scale * (isTarget ? 7 : 5));
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = isTarget ? 26 : 10;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * pulse, r * 0.82 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Inner echo ring + orbiting marker dots on the target.
    ctx.globalAlpha = done ? 0.2 : 0.55;
    ctx.lineWidth = Math.max(1.5, p.scale * 2.4);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 0.84 * pulse, r * 0.69 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (isTarget && !done) {
      ctx.fillStyle = '#fff3c4';
      ctx.shadowColor = '#ffd23e';
      ctx.shadowBlur = 12;
      for (let i = 0; i < 8; i += 1) {
        const ang = t * 1.6 + i * Math.PI / 4;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(ang) * r * pulse,
          p.y + Math.sin(ang) * r * 0.82 * pulse,
          Math.max(2, p.scale * 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
    if (!done && p.depth < 3400) {
      const label = isTarget
        ? `▼ RING ${ring.n} · ${ring.label} · ${Math.round(distanceTo(state, ring))} m`
        : `RING ${ring.n}`;
      ctx.font = `bold ${isTarget ? 19 : 15}px "Trebuchet MS", sans-serif`;
      const w = ctx.measureText(label).width + 18;
      const ly = p.y - r * 0.82 - 40;
      ctx.fillStyle = isTarget ? 'rgba(120,72,0,0.88)' : 'rgba(10,26,40,0.78)';
      ctx.beginPath();
      ctx.roundRect(p.x - w / 2, ly, w, 28, 8);
      ctx.fill();
      ctx.fillStyle = isTarget ? '#fff3c4' : '#cfeaff';
      ctx.textAlign = 'center';
      ctx.fillText(label, p.x, ly + 20);
      ctx.textAlign = 'left';
    }
  }
}

function paintShadow(ctx, state, project) {
  const head = state.headingDeg * Math.PI / 180;
  const ahead = 150;
  const sx = state.x + Math.sin(head) * ahead;
  const sy = state.y + Math.cos(head) * ahead;
  const p = project(sx, sy, terrainHeightFt(sx, sy));
  if (!p) return;
  const agl = Math.max(0, state.altFt - terrainHeightFt(state.x, state.y));
  const r = Math.max(8, 46 - agl * 0.035);
  ctx.fillStyle = `rgba(20,30,20,${Math.max(0.08, 0.4 - agl * 0.00035)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
}

// The mail plane, big and centre-frame, seen from behind and above.
function paintPlane(ctx, state, t) {
  const cx = W / 2;
  // Landed rollout sits lower so the grade card never hides the plane.
  const cy = 372 - state.pitchDeg * 2.2 + Math.sin(t * 2.1) * 2.5
    + (state.phase === 'landed' ? 66 : 0);
  ctx.save();
  ctx.translate(cx, cy);
  // Contact shadow (unrotated): grounds the aircraft on the runway
  // and fades with altitude, so it never reads as floating clip-art.
  const aglFt = state.phase === 'flying' ? Math.max(0, state.altFt - 35) : 0;
  const shadowA = Math.max(0.05, 0.38 - aglFt * 0.00045);
  const shadowR = 235 - Math.min(90, aglFt * 0.09);
  ctx.fillStyle = `rgba(18,24,18,${shadowA})`;
  ctx.beginPath();
  ctx.ellipse(10, 104 + Math.min(46, aglFt * 0.05), shadowR, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(18,24,18,${shadowA * 0.55})`;
  ctx.beginPath();
  ctx.ellipse(10, 104 + Math.min(46, aglFt * 0.05), shadowR * 0.62, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(state.bankDeg * Math.PI / 180 * 0.92);
  const blink = Math.sin(t * 5.2) > 0.55;
  // Wingtip vapour trails when fast and airborne: speed you can see.
  if (state.phase === 'flying' && state.speedKt > 62) {
    for (const side of [-1, 1]) {
      const trail = ctx.createLinearGradient(side * 224, 38, side * 300, 150);
      trail.addColorStop(0, 'rgba(255,255,255,0.55)');
      trail.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(side * 224, 38);
      ctx.quadraticCurveTo(side * 258, 92, side * 296, 152);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
  // Wings with red mail stripes and lit nav lights.
  for (const side of [-1, 1]) {
    const wingGrad = ctx.createLinearGradient(0, -6, 0, 50);
    wingGrad.addColorStop(0, '#fffdf4');
    wingGrad.addColorStop(1, '#d9d2bf');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(side * 26, -6);
    ctx.lineTo(side * 218, 26);
    ctx.lineTo(side * 226, 48);
    ctx.lineTo(side * 30, 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c73e33';
    ctx.beginPath();
    ctx.moveTo(side * 168, 18);
    ctx.lineTo(side * 218, 26);
    ctx.lineTo(side * 226, 48);
    ctx.lineTo(side * 172, 40);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = side < 0 ? '#ff3b30' : '#35e065';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = blink ? 26 : 10;
    ctx.beginPath(); ctx.arc(side * 224, 38, 7, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    // Aileron line + flap hint.
    ctx.strokeStyle = 'rgba(60,70,84,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(side * 70, 14); ctx.lineTo(side * 205, 38); ctx.stroke();
  }
  // Fuselage tapering to the tail, warm dawn shading.
  const body = ctx.createLinearGradient(-34, 0, 34, 0);
  body.addColorStop(0, '#d8d2c2');
  body.addColorStop(0.5, '#fffdf4');
  body.addColorStop(1, '#cfc7b2');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.bezierCurveTo(30, -96, 36, -30, 30, 34);
  ctx.bezierCurveTo(26, 78, 14, 108, 0, 118);
  ctx.bezierCurveTo(-14, 108, -26, 78, -30, 34);
  ctx.bezierCurveTo(-36, -30, -30, -96, 0, -118);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,76,88,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Cabin windows marching down the fuselage.
  ctx.fillStyle = '#33566e';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.ellipse(side * (24 - i * 2.5), -14 + i * 17, 3.6, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Red cheatline + mail roundel.
  ctx.fillStyle = '#c73e33';
  ctx.fillRect(-31, 18, 62, 9);
  ctx.beginPath(); ctx.arc(0, 52, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fffdf4';
  ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✉', 0, 58);
  ctx.textAlign = 'left';
  // Canopy glass with dawn reflection.
  const glass = ctx.createLinearGradient(0, -92, 0, -28);
  glass.addColorStop(0, '#ffe2b0');
  glass.addColorStop(0.45, '#7fb6d9');
  glass.addColorStop(1, '#2e5d80');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.bezierCurveTo(22, -88, 26, -52, 20, -30);
  ctx.lineTo(-20, -30);
  ctx.bezierCurveTo(-26, -52, -22, -88, 0, -96);
  ctx.fill();
  // Dawn glint streak across the glass.
  ctx.strokeStyle = 'rgba(255,246,220,0.85)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-13, -84);
  ctx.quadraticCurveTo(-4, -62, -9, -40);
  ctx.stroke();
  ctx.lineCap = 'butt';
  // Propeller: pale blur disc + blade streaks + spinner cone, so it
  // reads as a spinning prop at the nose, not a floating halo.
  if (state.throttle > 0.03 || state.speedKt > 8) {
    ctx.fillStyle = 'rgba(210,220,230,0.13)';
    ctx.beginPath();
    ctx.ellipse(0, -124, 62, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(235,242,248,0.45)';
    ctx.lineWidth = 2.5;
    for (const [a0, a1] of [[0.15, 1.25], [1.9, 3.0], [3.3, 4.4], [5.05, 6.1]]) {
      ctx.beginPath();
      ctx.ellipse(0, -124, 62, 11, 0, a0, a1);
      ctx.stroke();
    }
    ctx.fillStyle = '#c73e33';
    ctx.beginPath();
    ctx.moveTo(-9, -116); ctx.lineTo(9, -116); ctx.lineTo(0, -134);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(-3, -124, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // Touchdown tyre smoke on the rollout.
  if (state.phase === 'landed') {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) {
        ctx.fillStyle = `rgba(245,245,240,${0.34 - i * 0.07})`;
        ctx.beginPath();
        ctx.ellipse(side * (50 + i * 17), 88 + i * 3, 15 + i * 7, 8 + i * 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Tailplane + fin with registration stripe.
  ctx.fillStyle = '#f4f1e8';
  ctx.beginPath();
  ctx.moveTo(-72, 96); ctx.lineTo(72, 96); ctx.lineTo(60, 114); ctx.lineTo(-60, 114);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c73e33';
  ctx.beginPath();
  ctx.moveTo(-7, 66); ctx.lineTo(7, 66); ctx.lineTo(10, 116); ctx.lineTo(-10, 116);
  ctx.closePath(); ctx.fill();
  // Landing gear legs and wheels when down.
  if (state.gearDown) {
    ctx.strokeStyle = '#39424e';
    ctx.lineWidth = 6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 24, 26); ctx.lineTo(side * 44, 66); ctx.stroke();
      ctx.fillStyle = '#22282f';
      ctx.beginPath();
      ctx.ellipse(side * 46, 74, 11, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9aa4ae';
      ctx.beginPath(); ctx.arc(side * 46, 74, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // White tail strobe.
  if (blink) {
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 24;
    ctx.beginPath(); ctx.arc(0, 118, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

export function paintWorld(ctx, state, t) {
  const project = makeProjector(state);
  paintSky(ctx, state, t);
  // Sea base under everything, then the island mesh on top.
  ctx.fillStyle = '#2e7fa8';
  ctx.fillRect(0, project.horizonY, W, H - project.horizonY);
  paintTerrain(ctx, project);
  paintSeaGlitter(ctx, state, project, t);
  paintRunway(ctx, state, project, t);
  paintObjects(ctx, project, t);
  paintRings(ctx, state, project, t);
  paintShadow(ctx, state, project);
  paintPlane(ctx, state, t);
  // Warm dawn grade + soft vignette: depth without hiding the HUD.
  const vig = ctx.createRadialGradient(W / 2, 330, 340, W / 2, 360, 860);
  vig.addColorStop(0, 'rgba(255,180,110,0)');
  vig.addColorStop(1, 'rgba(24,16,38,0.30)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, 588);
}
