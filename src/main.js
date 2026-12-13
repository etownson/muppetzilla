import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { createDaySkyTexture } from './scene/textures.js';
import { CityEnvironment } from './scene/city.js';
import { MuppetBattleDirector } from './scene/muppets.js';
import { CrowdSystem } from './crowd/crowdSystem.js';
import { SoundEngine } from './audio/soundEngine.js';
import { computePuppetSpecs, MATERIAL_PROFILES } from './physics/muppetPhysics.js';

/**
 * Main entry point: Muppetzilla 80-Foot Realistic Puppet Physics City Scene
 */

// ---- 1. RENDERER & REALISTIC SUNLIT URBAN LIGHTING ----
const container = document.getElementById('canvas-container');
const calloutsLayer = document.getElementById('callouts-layer');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// Realistic sky dome & PMREM reflection environment so skyscraper glass reflects sky & clouds!
const skyTex = createDaySkyTexture();
const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromEquirectangular(skyTex);
scene.environment = envRT.texture;
scene.background = skyTex;
scene.fog = new THREE.FogExp2(0xc4d6e6, 0.0042);

// Warm afternoon sunlight casting crisp architectural & 80ft puppet shadows
const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.8);
sunLight.position.set(42, 68, 38);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 2048;
sunLight.shadow.mapSize.height = 2048;
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 175;
const d = 52;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight);

// Urban sky-to-asphalt hemisphere fill light
const hemiLight = new THREE.HemisphereLight(0x9ec8f0, 0x4d4a46, 0.95);
scene.add(hemiLight);

// Subtle bounce rim light so Antron fleece sheen pops from every angle
const bounceLight = new THREE.DirectionalLight(0xaac7e6, 0.65);
bounceLight.position.set(-36, 22, -32);
scene.add(bounceLight);

// ---- 2. CAMERA & CONTROLS ----
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.25, 450);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.492; // Never clip under the asphalt!
controls.minDistance = 8;
controls.maxDistance = 120;

const CAMERA_PRESETS = {
  street: {
    // Dramatic eyewitness street-level perspective looking UP at 80ft Muppets towering over taxis & crowd!
    pos: new THREE.Vector3(24.0, 3.6, 27.5),
    target: new THREE.Vector3(0.0, 12.2, 0.0),
  },
  helicopter: {
    // News chopper high-angle view showing the entire populous intersection & crowd flow
    pos: new THREE.Vector3(44.0, 36.0, 46.0),
    target: new THREE.Vector3(0.0, 8.5, 0.0),
  },
  plaza: {
    // Right beside the SE outdoor coffee plaza & cafe umbrellas
    pos: new THREE.Vector3(-23.5, 4.5, 25.0),
    target: new THREE.Vector3(2.0, 11.5, -2.0),
  },
};

let activeCamMode = 'street';
let camTransition = null;

function setCameraPreset(mode) {
  activeCamMode = mode;
  document.querySelectorAll('.cam-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.cam === mode);
  });
  if (mode !== 'auto' && CAMERA_PRESETS[mode]) {
    const preset = CAMERA_PRESETS[mode];
    camTransition = {
      startPos: camera.position.clone(),
      endPos: preset.pos.clone(),
      startTarget: controls.target.clone(),
      endTarget: preset.target.clone(),
      t: 0,
    };
  } else {
    camTransition = null;
  }
}

// Snap initial camera to dramatic street eyewitness shot!
camera.position.copy(CAMERA_PRESETS.street.pos);
controls.target.copy(CAMERA_PRESETS.street.target);
controls.update();

// ---- 3. FLOATING 3D-PROJECTED PHYSICS & CROWD CALLOUTS ----
let showCallouts = true;
const activeCallouts = [];

const CROWD_QUOTES = {
  PANIC: [
    'RUN!! 80-FOOT MONSTERS!!',
    'GET OUT OF THE STREET!!',
    'OH NO, IT\'S GOING TO SMASH THE TOWER!!',
    'CALL THE NATIONAL GUARD!!',
  ],
  CONFUSED: [
    'Wait... he just slammed into the 6th floor and BOUNCED OFF?!',
    'Hold on — that skyscraper window didn\'t even crack?!',
    'Did he just body-slam an 80-foot sofa cushion onto a cab?!',
    'Why is it snowing bright orange and teal lint?!',
  ],
  FILMING: [
    'OMG HE JUST HURLED HIM LIKE A GIANT BEANBAG! 📱',
    'MY TAXI IS FINE — IT JUST BOUNCED LIKE A TRAMPOLINE! 😂',
    'Bro look at him flying end-over-end with googly eyes!! 📱',
    'LIVE FROM MIDTOWN: 80-FOOT PLUSHIE WRESTLING!! 📱',
  ],
  CHEERING: [
    'THROW HIM AGAIN!! SUPLEX HIM!!',
    'IT BOUNCED TWICE OFF THE ASPHALT LIKE A PILLOW!!',
    '10/10 BEST MIDTOWN COMMUTE EVER!!',
    'LOOK OUT — INCOMING GIANT ORANGE PLUSHIE!! 😂',
  ],
  DESTRUCTIVE: [
    'THAT GLASS JUST SHATTERED — RUN!!',
    'IT CRUSHED THE TAXI!! GET BACK!!',
    'THE WET FOAM IS TOO HEAVY!! FLEE!!',
  ],
};

function spawnCallout(worldPos, text, cssClass = 'callout-physics', duration = 3.6) {
  if (!showCallouts) return;
  if (activeCallouts.length >= 6) {
    const oldest = activeCallouts.shift();
    oldest.el.remove();
  }
  const el = document.createElement('div');
  el.className = `callout-bubble ${cssClass}`;
  el.textContent = text;
  calloutsLayer.appendChild(el);
  activeCallouts.push({
    el,
    worldPos: worldPos.clone(),
    age: 0,
    duration,
  });
}

function updateCallouts(dt) {
  const proj = new THREE.Vector3();
  for (let i = activeCallouts.length - 1; i >= 0; i--) {
    const c = activeCallouts[i];
    c.age += dt;
    if (c.age >= c.duration || !showCallouts) {
      c.el.remove();
      activeCallouts.splice(i, 1);
      continue;
    }
    c.worldPos.y += dt * 0.85;
    proj.copy(c.worldPos).project(camera);
    if (proj.z > 1) {
      c.el.style.opacity = '0';
    } else {
      const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      c.el.style.left = `${sx}px`;
      c.el.style.top = `${sy}px`;
      const fade = c.age > c.duration - 0.7 ? (c.duration - c.age) / 0.7 : 1;
      c.el.style.opacity = String(THREE.MathUtils.clamp(fade, 0, 1));
    }
  }
}

// ---- 4. INSTANTIATE CITY, 80FT MUPPETS, CROWD & SOUND ----
const sound = new SoundEngine();
const city = new CityEnvironment(scene);

let currentProfile = 'authentic';
let crowdQuoteCooldown = 0;
let cameraShake = 0;

function addCameraShake(amount) {
  cameraShake = Math.min(1.1, cameraShake + amount);
}

const impactLogEl = document.getElementById('impact-log');

function appendImpactLog(puppetName, result) {
  const entry = document.createElement('div');
  let cls = 'log-entry';
  if (result.structuralBroken) cls += ' destructive';
  else if (result.damageLevel > 0.04) cls += ' minor';
  entry.className = cls;

  const shortPuppet = puppetName.split(' ')[0];
  entry.innerHTML = `
    <div class="log-title">${shortPuppet} → ${result.targetLabel}</div>
    <div class="log-detail">${result.summary}</div>
  `;
  impactLogEl.prepend(entry);
  while (impactLogEl.children.length > 8) {
    impactLogEl.lastChild.remove();
  }
}

const crowd = new CrowdSystem(scene, city, (puppet, pos, impact) => {
  sound.playImpact(impact);
  appendImpactLog(puppet.name, impact);
  if (impact.outcomeCode === 'PILLOW_BOOP') {
    spawnCallout(pos.clone().add(new THREE.Vector3(0, 2.5, 0)), `FWOMP! ${impact.peakStressKPa.toFixed(1)} kPa — Harmless Pillow Boop!`, 'callout-physics harmless', 3.4);
  } else {
    spawnCallout(pos.clone().add(new THREE.Vector3(0, 2.5, 0)), `IMPACT ${impact.peakStressKPa.toFixed(0)} kPa — Severe!`, 'callout-physics destructive', 3.4);
  }
});

const battle = new MuppetBattleDirector(scene, city, ({ puppet, worldPos, result, eventTag }) => {
  // Handle pure airborne launch / grapple whooshes (no solid surface impact yet)
  if (!result) {
    if (eventTag === 'LAUNCH_WHOOSH') {
      sound.playLaunchWhoosh(true);
      spawnCallout(worldPos.clone().add(new THREE.Vector3(0, 3.0, 0)), 'WHOOOOSH!! 80ft Foam Launch!', 'callout-physics', 2.2);
    } else if (eventTag === 'GRAPPLE_LIFT') {
      sound.playLaunchWhoosh(true);
    }
    return;
  }

  // 1. Feed REAL physics impact result directly into crowd psychology!
  crowd.observeImpact(worldPos, result);

  // 2. Synthesize physics-driven sound & dynamic camera impact punch!
  sound.playImpact(result);
  addCameraShake(result.structuralBroken ? 0.65 : (eventTag === 'WALL_SLAM' || eventTag === 'BODY_LANDING' ? 0.34 : 0.22));

  // 3. Log exact stress & yield numbers in telemetry drawer!
  appendImpactLog(puppet.name, result);

  // 4. Show crisp 3D physics callout right at the point of contact!
  const callPos = worldPos.clone().add(new THREE.Vector3(0, 2.6, 0));
  if (result.structuralBroken) {
    spawnCallout(callPos, `${result.peakStressKPa.toFixed(0)} kPa > Yield! ${result.outcomeCode.replace('_', ' ')}!`, 'callout-physics destructive', 3.8);
  } else if (eventTag === 'WALL_SLAM') {
    spawnCallout(callPos, `WALL BOUNCE! ${result.peakStressKPa.toFixed(1)} kPa · 0% Broken (Giant Fleece Smudge!)`, 'callout-physics harmless', 3.8);
  } else if (eventTag === 'UPPERCUT_LAUNCH') {
    spawnCallout(callPos, `SKY LAUNCH! ${result.peakStressKPa.toFixed(1)} kPa · 5.3t Hollow Foam Airborne!`, 'callout-physics harmless', 3.4);
  } else if (eventTag === 'TACKLE_HIT' || eventTag === 'DROPKICK_HIT') {
    spawnCallout(callPos, `PLUSH SLAM! ${result.peakStressKPa.toFixed(1)} kPa · Giant Lint Explosion!`, 'callout-physics harmless', 3.4);
  } else if (result.outcomeCode === 'GLASS_SMUDGE') {
    spawnCallout(callPos, `SQUISH! ${result.peakStressKPa.toFixed(1)} kPa (vs 62 kPa glass) · 0% Broken!`, 'callout-physics harmless', 3.8);
  } else if (result.outcomeCode === 'CAR_BOUNCED') {
    spawnCallout(callPos, `BOING! ${result.peakStressKPa.toFixed(1)} kPa · Taxi Undamaged (Alarm On!)`, 'callout-physics harmless', 3.8);
  } else if (result.outcomeCode === 'HARMLESS_SQUISH') {
    spawnCallout(callPos, `FWOMP! ${result.peakStressKPa.toFixed(1)} kPa · Foam Squished ${(result.foamSquishStrain * 100).toFixed(0)}%`, 'callout-physics harmless', 3.6);
  } else if (result.outcomeCode === 'MUPPET_BOUNCE') {
    spawnCallout(callPos, `PLUSH FWOMP! ${result.peakStressKPa.toFixed(1)} kPa · Giant Lint Cloud!`, 'callout-physics harmless', 3.4);
  } else if (result.outcomeCode === 'POLE_BENT') {
    spawnCallout(callPos, `TWANG! Arm Rod Bent Pole (${result.peakForceKN.toFixed(1)} kN)`, 'callout-physics', 3.5);
  }

  // 5. Spawn an organic crowd witness reaction bubble a split-second later!
  if (crowdQuoteCooldown <= 0) {
    crowdQuoteCooldown = 3.2;
    setTimeout(() => {
      const counts = crowd.counts;
      let bucket = 'PANIC';
      if (result.structuralBroken) bucket = 'DESTRUCTIVE';
      else if (counts.cheering > 120) bucket = 'CHEERING';
      else if (counts.filming > 110) bucket = 'FILMING';
      else if (counts.confused > 70) bucket = 'CONFUSED';

      const quotes = CROWD_QUOTES[bucket];
      const quote = quotes[Math.floor(Math.random() * quotes.length)];
      // Pick a witness standing near the curb facing the brawl
      const angle = Math.random() * Math.PI * 2;
      const wPos = new THREE.Vector3(Math.cos(angle) * 19.5, 2.8, Math.sin(angle) * 19.5);
      spawnCallout(wPos, `"${quote}"`, 'callout-crowd', 3.5);
    }, 550);
  }
});

// ---- 5. HUD & MATERIAL PROFILE BINDINGS ----
function updateSpecsHUD(profileKey) {
  const specs = computePuppetSpecs(profileKey);
  document.getElementById('spec-mass').textContent = `80 ft · ${specs.totalMassTons.toFixed(1)} t`;
  document.getElementById('spec-density').textContent = `${specs.bulkDensity.toFixed(1)} kg/m³`;
  const psi = specs.staticFootPressureKPa * 0.145038;
  document.getElementById('spec-foot').textContent = `${specs.staticFootPressureKPa.toFixed(1)} kPa (${psi.toFixed(1)} PSI)`;
  document.getElementById('spec-plateau').textContent =
    profileKey === 'denseKaiju' ? 'None (Solid)' : `${specs.profile.plateauStressKPa} kPa`;
}

function setMaterialProfile(profileKey) {
  currentProfile = profileKey;
  const prof = MATERIAL_PROFILES[profileKey];

  document.querySelectorAll('.profile-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.profile === profileKey);
  });

  city.resetDamage();
  city.setRaining(prof.isRaining);
  battle.setMaterialProfile(profileKey);
  crowd.setMaterialProfile(profileKey);

  // Darken daylight mood slightly when rain-soaked mode is on!
  if (prof.isRaining) {
    sunLight.intensity = 1.45;
    hemiLight.intensity = 0.72;
    scene.fog.color.setHex(0x8899aa);
    scene.fog.density = 0.0075;
  } else {
    sunLight.intensity = 2.8;
    hemiLight.intensity = 0.95;
    scene.fog.color.setHex(0xc4d6e6);
    scene.fog.density = 0.0042;
  }

  updateSpecsHUD(profileKey);

  impactLogEl.innerHTML = '';
  appendImpactLog('System', {
    targetLabel: prof.shortName,
    summary: prof.subtitle,
    structuralBroken: false,
    damageLevel: 0,
  });

  // Kick straight into an overhead throw into a glass tower so the user sees the physical difference immediately!
  battle.queueManualAction('OVERHEAD_HURL');
}

document.querySelectorAll('.profile-btn').forEach((btn) => {
  btn.addEventListener('click', () => setMaterialProfile(btn.dataset.profile));
});

document.querySelectorAll('.cam-btn').forEach((btn) => {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.cam));
});

document.querySelectorAll('.action-btn').forEach((btn) => {
  btn.addEventListener('click', () => battle.queueManualAction(btn.dataset.action));
});

const soundBtn = document.getElementById('sound-btn');
soundBtn.addEventListener('click', () => {
  const on = sound.toggle();
  soundBtn.textContent = on ? 'Sound: On' : 'Sound: Off';
  soundBtn.classList.toggle('sound-on', on);
});

const calloutsBtn = document.getElementById('callouts-btn');
calloutsBtn.addEventListener('click', () => {
  showCallouts = !showCallouts;
  calloutsBtn.textContent = showCallouts ? 'Labels: On' : 'Labels: Off';
  calloutsBtn.classList.toggle('active', showCallouts);
});

const labPanel = document.getElementById('lab-panel');
const collapseBtn = document.getElementById('collapse-btn');
document.getElementById('lab-header').addEventListener('click', () => {
  labPanel.classList.toggle('collapsed');
  collapseBtn.textContent = labPanel.classList.contains('collapsed') ? '▸' : '▾';
});

// Cancel auto-transition if user manually grabs orbit controls
controls.addEventListener('start', () => {
  camTransition = null;
});

updateSpecsHUD('authentic');

// ---- 6. LIVE HUD TELEMETRY UPDATER ----
let hudAccum = 0;
function updateTelemetryHUD() {
  const c = crowd.counts;
  const total = Math.max(1, c.panic + c.confused + c.filming + c.cheering);

  document.getElementById('bar-panic').style.width = `${(c.panic / total) * 100}%`;
  document.getElementById('bar-confused').style.width = `${(c.confused / total) * 100}%`;
  document.getElementById('bar-filming').style.width = `${(c.filming / total) * 100}%`;
  document.getElementById('bar-cheering').style.width = `${(c.cheering / total) * 100}%`;

  document.getElementById('cnt-panic').textContent = c.panic;
  document.getElementById('cnt-confused').textContent = c.confused;
  document.getElementById('cnt-filming').textContent = c.filming;
  document.getElementById('cnt-cheering').textContent = c.cheering;

  // Dynamic Crowd Headline driven by live majority state!
  const headlineBox = document.getElementById('crowd-headline');
  const headlineText = document.getElementById('headline-text');
  headlineBox.className = 'crowd-headline';

  if (c.panic >= c.confused && c.panic >= c.filming && c.panic >= c.cheering) {
    if (city.damageStats.windowsBroken > 0 || city.damageStats.carsCrushed > 0) {
      headlineText.textContent = 'GENUINE PANIC: Heavy impacts shattering glass & crushing cars — crowd evacuating!';
    } else {
      headlineText.textContent = 'INITIAL PANIC: 420 pedestrians fleeing two 80-foot monsters towering over Midtown!';
    }
  } else if (c.cheering >= c.filming && c.cheering >= c.confused) {
    headlineBox.classList.add('state-cheering');
    headlineText.textContent = 'CHEERING & LAUGHING: Zero structural damage — downtown realizes they\'re harmless polyfoam puppets!';
  } else if (c.filming >= c.confused) {
    headlineBox.classList.add('state-filming');
    headlineText.textContent = 'PHONES OUT 📱: Pedestrians rushing back toward the curb to film the squishy 80ft plush brawl!';
  } else {
    headlineBox.classList.add('state-confused');
    headlineText.textContent = 'STUNNED CONFUSION: Skyscraper glass survived a direct 80ft punch with only a fleece smudge?!';
  }

  // Damage counters
  const d = city.damageStats;
  const setDmg = (rowId, valId, val, dangerThreshold = 1, fmt = (v) => String(v)) => {
    document.getElementById(valId).textContent = fmt(val);
    const row = document.getElementById(rowId);
    row.className = 'dmg-row ' + (val >= dangerThreshold ? 'danger' : (val > 0 ? 'warn' : 'zero'));
  };

  setDmg('row-windows', 'dmg-windows', d.windowsBroken, 1);
  setDmg('row-cars', 'dmg-cars', d.carsCrushed, 1);
  document.getElementById('dmg-smudges').textContent = d.fleeceSmudges;
  document.getElementById('dmg-alarms').textContent = d.carAlarmsTriggered;
  document.getElementById('dmg-poles').textContent = d.lamppostsBent + d.lamppostsSnapped;
  document.getElementById('dmg-props').textContent = d.propsToppled;
  document.getElementById('dmg-fuzz').textContent = `${d.fuzzShedKg.toFixed(1)} kg`;
}

// ---- 7. MAIN ANIMATION LOOP ----
const clock = new THREE.Clock();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  crowdQuoteCooldown = Math.max(0, crowdQuoteCooldown - dt);

  // Camera transitions & Auto-Director cinematic orbit
  if (camTransition) {
    camTransition.t = Math.min(1, camTransition.t + dt * 1.4);
    const ease = 1 - Math.pow(1 - camTransition.t, 3);
    camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
    controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
    if (camTransition.t >= 1) camTransition = null;
  } else if (activeCamMode === 'auto') {
    const angle = elapsed * 0.14;
    const rad = 32 + Math.sin(elapsed * 0.25) * 9;
    const h = 4.5 + (Math.sin(elapsed * 0.18) * 0.5 + 0.5) * 18;
    camera.position.lerp(new THREE.Vector3(Math.cos(angle) * rad, h, Math.sin(angle) * rad), dt * 1.8);
    controls.target.lerp(new THREE.Vector3(0, 11.2, 0), dt * 2.0);
  }

  controls.update();

  // Apply crisp impact micro-shake temporarily during render (never drifts OrbitControls!)
  const shakeOffset = new THREE.Vector3();
  if (cameraShake > 0.005) {
    cameraShake *= Math.exp(-8.5 * dt);
    shakeOffset.set(
      (Math.random() - 0.5) * cameraShake * 0.9,
      (Math.random() - 0.5) * cameraShake * 0.9,
      (Math.random() - 0.5) * cameraShake * 0.6
    );
    camera.position.add(shakeOffset);
  }

  // Step physics, 80ft Muppet choreography, city dynamics, and crowd psychology
  battle.update(dt, elapsed);
  city.update(dt, elapsed);
  crowd.update(dt, elapsed, battle.puppets);
  updateCallouts(dt);

  hudAccum += dt;
  if (hudAccum >= 0.16) {
    hudAccum = 0;
    updateTelemetryHUD();
  }

  renderer.render(scene, camera);

  // Restore un-shaken camera position so OrbitControls stays rock-steady
  if (shakeOffset.lengthSq() > 0) {
    camera.position.sub(shakeOffset);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
