import * as THREE from 'three';

/**
 * Procedural high-resolution CanvasTexture generators for realistic urban PBR materials
 * and tactile Antron fleece / felt Muppet surfaces.
 */

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Generate a realistic modern glass-and-steel curtain-wall skyscraper facade texture set
 * (albedo + roughness + bump).
 */
export function createGlassTowerTextures(tintHex = '#3a566e', mullionHex = '#1f2832') {
  const w = 512;
  const h = 1024;
  const colCanvas = createCanvas(w, h);
  const ctx = colCanvas.getContext('2d');

  const roughCanvas = createCanvas(w, h);
  const rctx = roughCanvas.getContext('2d');

  // Base metallic mullion frame
  ctx.fillStyle = mullionHex;
  ctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#888888';
  rctx.fillRect(0, 0, w, h);

  const cols = 8;
  const rows = 16;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    // Spandrel band between floors
    ctx.fillStyle = '#1d2630';
    ctx.fillRect(0, r * ch, w, ch * 0.24);
    rctx.fillStyle = '#555555';
    rctx.fillRect(0, r * ch, w, ch * 0.24);

    for (let c = 0; c < cols; c++) {
      const x = c * cw + 3;
      const y = r * ch + ch * 0.24 + 2;
      const pw = cw - 6;
      const ph = ch * 0.76 - 4;

      // Subtle variation per office window (blinds, interior depth, warm office lights)
      const seed = Math.sin((r * 37 + c * 17) * 12.9898) * 43758.5453;
      const rand = seed - Math.floor(seed);

      const grad = ctx.createLinearGradient(x, y, x, y + ph);
      if (rand > 0.76) {
        // Warm lit office interior visible behind reflective glass
        grad.addColorStop(0, '#5a6d7b');
        grad.addColorStop(0.55, '#8e8a73');
        grad.addColorStop(1, '#4c5761');
      } else if (rand > 0.42) {
        // Sky-reflecting tinted glass
        grad.addColorStop(0, tintHex);
        grad.addColorStop(0.5, '#597a96');
        grad.addColorStop(1, '#263848');
      } else {
        // Shaded interior with horizontal blinds
        grad.addColorStop(0, '#2a3d4f');
        grad.addColorStop(1, '#1a2733');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, pw, ph);

      // Blinds lines on some offices
      if (rand < 0.38) {
        ctx.fillStyle = 'rgba(200, 215, 228, 0.14)';
        for (let b = 0; b < ph * 0.45; b += 4) {
          ctx.fillRect(x + 1, y + b, pw - 2, 1.5);
        }
      }

      // Very low roughness on glass panes for crisp sky reflections
      rctx.fillStyle = '#181818';
      rctx.fillRect(x, y, pw, ph);
    }
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

/**
 * Generate classic pre-war masonry / brick / limestone Manhattan-style mid-rise facade
 */
export function createMasonryBuildingTextures(baseHex = '#9c7862', trimHex = '#c9bba8') {
  const w = 512;
  const h = 1024;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const roughCanvas = createCanvas(w, h);
  const rctx = roughCanvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#d8d8d8';
  rctx.fillRect(0, 0, w, h);

  // Subtle brick/stone coursing noise
  for (let y = 0; y < h; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(0, y, w, 2);
  }
  for (let i = 0; i < 2400; i++) {
    const rx = (i * 97) % w;
    const ry = (i * 193) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(rx, ry, 10, 6);
  }

  const cols = 6;
  const rows = 12;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    // Stone belt course every 3 floors
    if (r % 3 === 0) {
      ctx.fillStyle = trimHex;
      ctx.fillRect(0, r * ch, w, 9);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, r * ch + 9, w, 4);
    }

    for (let c = 0; c < cols; c++) {
      const wx = c * cw + 14;
      const wy = r * ch + 18;
      const ww = cw - 28;
      const wh = ch - 30;

      // Stone lintel & sill
      ctx.fillStyle = trimHex;
      ctx.fillRect(wx - 4, wy - 6, ww + 8, 7);
      ctx.fillRect(wx - 4, wy + wh, ww + 8, 6);

      // Recessed window shadow
      ctx.fillStyle = '#1b222a';
      ctx.fillRect(wx, wy, ww, wh);

      // Glass interior
      const rand = Math.abs(Math.sin(r * 23.1 + c * 91.7));
      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (rand > 0.72) {
        grad.addColorStop(0, '#505b66');
        grad.addColorStop(1, '#8c7e5d');
      } else {
        grad.addColorStop(0, '#304354');
        grad.addColorStop(1, '#1e2b36');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);

      // Sash muntins
      ctx.fillStyle = '#d4cdc0';
      ctx.fillRect(wx + 2, wy + wh * 0.5, ww - 4, 3);
      ctx.fillRect(wx + ww * 0.5 - 1, wy + 2, 2, wh - 4);

      rctx.fillStyle = '#1f1f1f';
      rctx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap };
}

/**
 * Generate ground-floor retail storefront texture with warm shop windows and signage
 */
export function createStorefrontTexture(shopName = 'METRO DELI', accentHex = '#c43b2b') {
  const w = 512;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Granite base plinth
  ctx.fillStyle = '#383a3e';
  ctx.fillRect(0, 0, w, h);

  // Sign fascia band
  ctx.fillStyle = accentHex;
  ctx.fillRect(10, 14, w - 20, 56);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 18, w - 28, 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shopName, w / 2, 43);

  // Large shop display windows
  for (let i = 0; i < 3; i++) {
    const x = 18 + i * 162;
    const y = 84;
    const ww = 148;
    const wh = 144;
    const grad = ctx.createLinearGradient(x, y, x, y + wh);
    grad.addColorStop(0, '#4f6473');
    grad.addColorStop(0.55, '#9d8c6c');
    grad.addColorStop(1, '#3d362c');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, ww, wh);

    // Subtle merchandise silhouettes inside
    ctx.fillStyle = 'rgba(30,25,20,0.45)';
    ctx.fillRect(x + 14, y + wh - 44, ww - 28, 40);
    ctx.strokeStyle = '#1a1d20';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, ww, wh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generate realistic urban asphalt intersection texture with crosswalks, lane markings,
 * wear tracks, and subtle asphalt grain.
 */
export function createCityRoadTexture() {
  const size = 1024;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Base weathered dark asphalt
  ctx.fillStyle = '#33363b';
  ctx.fillRect(0, 0, size, size);

  // Asphalt aggregate speckle
  for (let i = 0; i < 32000; i++) {
    const x = (i * 173 + (i % 7) * 29) % size;
    const y = (i * 257 + (i % 13) * 41) % size;
    const v = 42 + (i % 34);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear tracks along roads
  ctx.fillStyle = 'rgba(20, 22, 25, 0.25)';
  ctx.fillRect(size * 0.36, 0, size * 0.28, size);
  ctx.fillRect(0, size * 0.36, size, size * 0.28);

  // Double yellow center lines stopping before intersection box
  const drawDoubleYellow = (x1, y1, x2, y2, vertical) => {
    ctx.strokeStyle = '#d4a62a';
    ctx.lineWidth = 4;
    const off = 4.5;
    ctx.beginPath();
    if (vertical) {
      ctx.moveTo(x1 - off, y1); ctx.lineTo(x2 - off, y2);
      ctx.moveTo(x1 + off, y1); ctx.lineTo(x2 + off, y2);
    } else {
      ctx.moveTo(x1, y1 - off); ctx.lineTo(x2, y2 - off);
      ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off);
    }
    ctx.stroke();
  };

  const mid = size / 2;
  const boxMin = size * 0.33;
  const boxMax = size * 0.67;

  drawDoubleYellow(mid, 0, mid, boxMin - 34, true);
  drawDoubleYellow(mid, boxMax + 34, mid, size, true);
  drawDoubleYellow(0, mid, boxMin - 34, mid, false);
  drawDoubleYellow(boxMax + 34, mid, size, mid, false);

  // Dashed white lane dividers
  ctx.strokeStyle = 'rgba(235, 238, 240, 0.72)';
  ctx.lineWidth = 3;
  ctx.setLineDash([20, 22]);
  const laneOff = size * 0.085;
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(mid + sign * laneOff, 0); ctx.lineTo(mid + sign * laneOff, boxMin - 34);
    ctx.moveTo(mid + sign * laneOff, boxMax + 34); ctx.lineTo(mid + sign * laneOff, size);
    ctx.moveTo(0, mid + sign * laneOff); ctx.lineTo(boxMin - 34, mid + sign * laneOff);
    ctx.moveTo(boxMax + 34, mid + sign * laneOff); ctx.lineTo(size, mid + sign * laneOff);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Zebra crosswalk stripes around all 4 sides of the central intersection
  ctx.fillStyle = 'rgba(232, 234, 236, 0.82)';
  const stripeCount = 11;
  const span = boxMax - boxMin - 24;
  for (let i = 0; i < stripeCount; i++) {
    const t = boxMin + 12 + (i + 0.5) * (span / stripeCount);
    // North & South crosswalks
    ctx.fillRect(t - 8, boxMin - 30, 16, 28);
    ctx.fillRect(t - 8, boxMax + 2, 16, 28);
    // West & East crosswalks
    ctx.fillRect(boxMin - 30, t - 8, 28, 16);
    ctx.fillRect(boxMax + 2, t - 8, 28, 16);
  }

  // Stop lines
  ctx.fillStyle = 'rgba(240, 240, 240, 0.85)';
  ctx.fillRect(mid, boxMin - 38, boxMax - mid, 5);
  ctx.fillRect(boxMin, boxMax + 34, mid - boxMin, 5);
  ctx.fillRect(boxMin - 38, boxMin, 5, mid - boxMin);
  ctx.fillRect(boxMax + 34, mid, 5, boxMax - mid);

  // Manhole covers
  ctx.fillStyle = '#24272b';
  for (const [mx, my] of [[mid - 42, mid - 46], [mid + 64, mid + 38]]) {
    ctx.beginPath();
    ctx.arc(mx, my, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#474c54';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generate tiled concrete sidewalk texture
 */
export function createSidewalkTexture() {
  const size = 512;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#9b9d9e';
  ctx.fillRect(0, 0, size, size);

  // Concrete subtle noise
  for (let i = 0; i < 8000; i++) {
    const x = (i * 89) % size;
    const y = (i * 151) % size;
    const d = 140 + (i % 32);
    ctx.fillStyle = `rgb(${d},${d},${d - 2})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Paving slab joints
  ctx.strokeStyle = 'rgba(60, 62, 65, 0.55)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generate realistic tactile Antron Fleece / Muppet Plush weave + bump map + Henson stitch seam!
 * Gives the giant puppets unmistakably fuzzy textile fabric detail even up close.
 */
export function createAntronFleeceTextures(baseColorHex = '#e66a24', secondaryHex = '#c94c14') {
  const size = 512;
  const colCanvas = createCanvas(size, size);
  const ctx = colCanvas.getContext('2d');

  const bumpCanvas = createCanvas(size, size);
  const bctx = bumpCanvas.getContext('2d');

  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Thousands of fuzzy fleece fibers & nap clumps
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 4 + Math.random() * 10;
    const ang = Math.random() * Math.PI * 2;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;

    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.12)' : (i % 3 === 1 ? secondaryHex : 'rgba(0,0,0,0.1)');
    ctx.lineWidth = 1.2 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();

    const bv = Math.floor(70 + Math.random() * 150);
    bctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bctx.lineWidth = 1.5;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x + dx, y + dy);
    bctx.stroke();
  }

  // Subtle Henson puppet ladder-stitch seam line down center
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  bctx.strokeStyle = '#383838';
  bctx.lineWidth = 3;
  bctx.beginPath();
  bctx.moveTo(size * 0.5, 0);
  bctx.lineTo(size * 0.5, size);
  bctx.stroke();

  for (let y = 6; y < size; y += 14) {
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.moveTo(size * 0.5 - 5, y);
    ctx.lineTo(size * 0.5 + 5, y);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  return { map, bumpMap };
}

/**
 * Create a dramatic golden-hour blockbuster daytime sky dome equirectangular texture
 * (used for both scene background and PMREM glass-tower reflection environment map!)
 */
export function createDaySkyTexture() {
  const w = 1024;
  const h = 512;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Rich cinematic late-afternoon sky gradient (deep cobalt zenith -> warm amber horizon)
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#133769'); // Deep cinema zenith blue
  grad.addColorStop(0.26, '#366ea8');
  grad.addColorStop(0.43, '#8fb4d4');
  grad.addColorStop(0.49, '#f2cfa8'); // Golden-hour metropolitan horizon glow
  grad.addColorStop(0.52, '#d6b394');
  grad.addColorStop(0.56, '#6e7680'); // Distant skyline haze
  grad.addColorStop(1.0, '#2e333a'); // Warm-shaded asphalt bounce
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Warm rim-lit cumulus clouds drifting across upper sky
  for (let i = 0; i < 46; i++) {
    const cx = (i * 119 + 35) % w;
    const cy = 62 + ((i * 53) % 160);
    const rx = 42 + (i % 5) * 26;
    const ry = 12 + (i % 4) * 7;
    const cg = ctx.createRadialGradient(cx, cy - ry * 0.25, 4, cx, cy, rx);
    cg.addColorStop(0, 'rgba(255, 244, 224, 0.78)');
    cg.addColorStop(0.5, 'rgba(244, 220, 198, 0.36)');
    cg.addColorStop(1, 'rgba(244, 220, 198, 0.0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dramatic low-angle golden sun disc glow
  const sx = w * 0.20;
  const sy = h * 0.34;
  const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 130);
  sg.addColorStop(0, 'rgba(255, 252, 236, 1.0)');
  sg.addColorStop(0.16, 'rgba(255, 228, 172, 0.85)');
  sg.addColorStop(0.48, 'rgba(255, 192, 128, 0.28)');
  sg.addColorStop(1, 'rgba(255, 192, 128, 0.0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sx, sy, 130, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

/**
 * Soft radial sprite texture for lint clouds, fuzz tufts, and dust puffs
 */
export function createFuzzParticleTexture() {
  const size = 64;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx - 2);
  grad.addColorStop(0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Tiny fuzzy hairs radiating from center
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (cx - 4), cy + Math.sin(a) * (cy - 4));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
