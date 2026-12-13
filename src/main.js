import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createDaySkyTexture } from './scene/textures.js';
import { CityEnvironment } from './scene/city.js';
import { MuppetBattleDirector } from './scene/muppets.js';
import { CrowdSystem } from './crowd/crowdSystem.js';
import { SoundEngine } from './audio/soundEngine.js';
import { computePuppetSpecs, MATERIAL_PROFILES } from './physics/muppetPhysics.js';

/**
 * Main entry point: Muppetzilla — Cinematic 80-Foot Anthropomorphic Polyfoam Titan Clash
 */

// ---- 1. RENDERER, POST-PROCESSING BLOOM & GOLDEN-HOUR CINEMA LIGHTING ----
const container = document.getElementById('canvas-container');
const calloutsLayer = document.getElementById('callouts-layer');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// Golden-hour metropolitan sky & PMREM environment for vivid skyscraper reflections
const skyTex = createDaySkyTexture();
const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromEquirectangular(skyTex);
scene.environment = envRT.texture;
scene.background = skyTex;
scene.fog = new THREE.FogExp2(0xd8c3b0, 0.0044); // Warm late-afternoon urban haze

// Low-angle diagonal golden-hour key sunlight casting dramatic long shadows
const sunLight = new THREE.DirectionalLight(0xffddb0, 3.35);
sunLight.position.set(54, 42, 46);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 2048;
sunLight.shadow.mapSize.height = 2048;
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 185;
const d = 54;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight);

// Cool sky-to-warm-asphalt cinema fill (classic teal-shadow / amber-key contrast)
const hemiLight = new THREE.HemisphereLight(0x7fb4e8, 0x54453a, 0.92);
scene.add(hemiLight);

// Dramatic warm rim-backlight to catch shaggy Antron fleece silhouettes
const rimLight = new THREE.DirectionalLight(0xffb878, 1.05);
rimLight.position.set(-48, 26, -42);
scene.add(rimLight);

// Floating golden-hour sunlit dust & ambient lint motes in the urban canyon
const dustCount = 260;
const dustPositions = new Float32Array(dustCount * 3);
for (let i = 0; i < dustCount; i++) {
  dustPositions[i * 3] = (Math.random() - 0.5) * 68;
  dustPositions[i * 3 + 1] = 1.5 + Math.random() * 34;
  dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 68;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
const dustMat = new THREE.PointsMaterial({
  color: 0xffe9c8,
  size: 0.22,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});
const ambientDust = new THREE.Points(dustGeo, dustMat);
scene.add(ambientDust);

// ---- 2. CAMERA, ORBIT CONTROLS & BLOCKBUSTER CINEMA DIRECTOR ----
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.25, 450);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.493;
controls.minDistance = 8;
controls.maxDistance = 125;

// Post-processing pipeline (subtle filmic bloom on glass glints, car alarms, & smartphones!)
let composer = null;
let bloomPass = null;
try {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22, // Subtle cinema bloom strength
    0.45, // Soft radius
    0.85  // Only bright specular glints, headlights, & screens bloom
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
} catch (_) {
  composer = null;
}

const CAMERA_PRESETS = {
  street: {
    pos: new THREE.Vector3(24.5, 2.2, 26.5),
    target: new THREE.Vector3(0.0, 12.6, 0.0),
    fov: 48,
  },
  tower: {
    pos: new THREE.Vector3(-24.0, 15.5, 24.5),
    target: new THREE.Vector3(1.5, 13.0, -2.0),
    fov: 44,
  },
  helicopter: {
    pos: new THREE.Vector3(44.0, 34.0, 44.0),
    target: new THREE.Vector3(0.0, 9.5, 0.0),
    fov: 45,
  },
};

// Film-school curated shot list for the autonomous Cinema Director!
const DIRECTOR_SHOTS = [
  {
    name: 'Low-Angle Hero Street',
    basePos: new THREE.Vector3(23.5, 2.1, 25.5),
    dollyVel: new THREE.Vector3(-1.3, 0.08, 0.45),
    fov: 46,
    duration: 5.8,
  },
  {
    name: '5th-Floor Tower Action',
    basePos: new THREE.Vector3(-23.5, 14.5, 23.0),
    dollyVel: new THREE.Vector3(1.1, -0.35, 0.7),
    fov: 42,
    duration: 5.4,
  },
  {
    name: 'Crosswalk Tracking Dolly',
    basePos: new THREE.Vector3(-25.0, 2.6, -18.5),
    dollyVel: new THREE.Vector3(0.6, 0.12, 1.8),
    fov: 48,
    duration: 5.6,
  },
  {
    name: 'News Chopper Crane Sweep',
    basePos: new THREE.Vector3(38.0, 28.5, -34.0),
    dollyVel: new THREE.Vector3(-2.6, -0.6, 1.9),
    fov: 44,
    duration: 5.8,
  },
];

let activeCamMode = 'director';
let directorShotIdx = 0;
let directorShotTimer = 0;
let camTransition = null;
const smoothedFocus = new THREE.Vector3(0, 11.5, 0);

function applyDirectorShot(idx) {
  directorShotIdx = idx % DIRECTOR_SHOTS.length;
  directorShotTimer = 0;
  const shot = DIRECTOR_SHOTS[directorShotIdx];
  camera.position.copy(shot.basePos);
  camera.fov = shot.fov;
  camera.updateProjectionMatrix();
}

function setCameraPreset(mode) {
  activeCamMode = mode;
  document.querySelectorAll('.cam-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.cam === mode);
  });
  if (mode === 'director') {
    camTransition = null;
    applyDirectorShot(directorShotIdx);
  } else if (CAMERA_PRESETS[mode]) {
    const preset = CAMERA_PRESETS[mode];
    camTransition = {
      startPos: camera.position.clone(),
      endPos: preset.pos.clone(),
      startTarget: controls.target.clone(),
      endTarget: preset.target.clone(),
      startFov: camera.fov,
      endFov: preset.fov,
      t: 0,
    };
  }
}

applyDirectorShot(0);
controls.target.copy(smoothedFocus);
controls.update();

// ---- 3. FLOATING 3D-PROJECTED PHYSICS & CROWD CALLOUTS ----
let showCallouts = true;
const activeCallouts = [];

const CROWD_QUOTES = {
  PANIC: [
    'RUN!! 80-FOOT MONSTERS IN MIDTOWN!!',
    'GET OUT OF THE INTERSECTION!!',
    'OH NO — HE\'S THROWING HIM AT THE TOWER!!',
    'WATCH OUT FOR THE FALLING GLASS!!',
  ],
  CONFUSED: [
    'Wait... he just slammed into the 6th floor and BOUNCED OFF?!',
    'Hold on — that skyscraper window didn\'t even crack?!',
    'Did he just body-slam an 80-foot foam cushion onto a cab?!',
    'Why is it snowing bright orange and teal lint?!',
  ],
  FILMING: [
    'OMG HE JUST HURLED HIM LIKE A GIANT BEANBAG! 📱',
    'MY TAXI IS FINE — IT JUST BOUNCED LIKE A TRAMPOLINE! 😂',
    'Bro look at the foam sneakers and stitched vest!! 📱',
    'LIVE FROM MIDTOWN: 80-FOOT PLUSH TITAN WRESTLING!! 📱',
  ],
  CHEERING: [
    'THROW HIM AGAIN!! SUPLEX HIM!!',
    'IT BOUNCED TWICE OFF THE ASPHALT LIKE A SOFA CUSHION!!',
    '10/10 BEST MIDTOWN COMMUTE EVER!!',
    'LOOK OUT — INCOMING GIANT ORANGE PLUSHIE!! 😂',
  ],
  DESTRUCTIVE: [
    'THAT GLASS JUST SHATTERED — RUN!!',
    'IT CRUSHED THE TAXI!! GET BACK!!',
    'THE WET FOAM IS TOO HEAVY!! FLEE!!',
  ],
};

function spawnCallout(worldPos, text, cssClass = 'callout-physics', duration = 3.4) {
  if (!showCallouts || document.body.classList.contains('clean-cinema')) return;
  if (activeCallouts.length >= 5) {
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
  const hideAll = !showCallouts || document.body.classList.contains('clean-cinema');
  for (let i = activeCallouts.length - 1; i >= 0; i--) {
    const c = activeCallouts[i];
    c.age += dt;
    if (c.age >= c.duration || hideAll) {
      c.el.remove();
      activeCallouts.splice(i, 1);
      continue;
    }
    c.worldPos.y += dt * 0.8;
    proj.copy(c.worldPos).project(camera);
    if (proj.z > 1) {
      c.el.style.opacity = '0';
    } else {
      const sx = (proj.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight;
      c.el.style.left = `${sx}px`;
      c.el.style.top = `${sy}px`;
      const fade = c.age > c.duration - 0.65 ? (c.duration - c.age) / 0.65 : 1;
      c.el.style.opacity = String(THREE.MathUtils.clamp(fade, 0, 1));
    }
  }
}

// ---- 4. INSTANTIATE CITY, 80FT ANTHROPOMORPHIC MUPPETS, CROWD & SOUND ----
const sound = new SoundEngine();
const city = new CityEnvironment(scene);

let currentProfile = 'authentic';
let crowdQuoteCooldown = 0;
let cameraShake = 0;
let slowMoTimer = 0; // Cinema bullet-time micro-hitstop on massive impacts!

function addCameraShake(amount) {
  cameraShake = Math.min(1.05, cameraShake + amount);
}

function triggerCinemaHitstop(durationSec = 0.24) {
  slowMoTimer = Math.max(slowMoTimer, durationSec);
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
    spawnCallout(pos.clone().add(new THREE.Vector3(0, 2.5, 0)), `FWOMP! ${impact.peakStressKPa.toFixed(1)} kPa — Harmless Foam Bump!`, 'callout-physics harmless', 3.2);
  } else {
    spawnCallout(pos.clone().add(new THREE.Vector3(0, 2.5, 0)), `IMPACT ${impact.peakStressKPa.toFixed(0)} kPa — Severe!`, 'callout-physics destructive', 3.2);
  }
});

const battle = new MuppetBattleDirector(scene, city, ({ puppet, worldPos, result, eventTag }) => {
  if (!result) {
    if (eventTag === 'LAUNCH_WHOOSH') {
      sound.playLaunchWhoosh(true);
    } else if (eventTag === 'GRAPPLE_LIFT') {
      sound.playLaunchWhoosh(false);
    }
    return;
  }

  // 1. Feed REAL physics impact result directly into crowd psychology!
  crowd.observeImpact(worldPos, result);

  // 2. Sound, camera shake & subtle cinema slow-motion hitstop on marquee hits!
  sound.playImpact(result);
  addCameraShake(result.structuralBroken ? 0.65 : (eventTag === 'WALL_SLAM' || eventTag === 'BODY_LANDING' ? 0.36 : 0.22));
  if (eventTag === 'WALL_SLAM' || eventTag === 'UPPERCUT_LAUNCH' || eventTag === 'TACKLE_HIT' || result.structuralBroken) {
    triggerCinemaHitstop(0.22);
  }

  // 3. Telemetry log
  appendImpactLog(puppet.name, result);

  // 4. Crisp 3D contact callout
  const callPos = worldPos.clone().add(new THREE.Vector3(0, 2.8, 0));
  if (result.structuralBroken) {
    spawnCallout(callPos, `${result.peakStressKPa.toFixed(0)} kPa > Yield! ${result.outcomeCode.replace('_', ' ')}!`, 'callout-physics destructive', 3.6);
  } else if (eventTag === 'WALL_SLAM') {
    spawnCallout(callPos, `WALL BOUNCE! ${result.peakStressKPa.toFixed(1)} kPa · 0% Broken (Giant Fleece Smudge!)`, 'callout-physics harmless', 3.6);
  } else if (eventTag === 'UPPERCUT_LAUNCH') {
    spawnCallout(callPos, `SKY LAUNCH! ${result.peakStressKPa.toFixed(1)} kPa · 5.3t Hollow Foam Airborne!`, 'callout-physics harmless', 3.2);
  } else if (eventTag === 'TACKLE_HIT' || eventTag === 'DROPKICK_HIT') {
    spawnCallout(callPos, `FOAM SLAM! ${result.peakStressKPa.toFixed(1)} kPa · Giant Lint Cloud!`, 'callout-physics harmless', 3.2);
  } else if (result.outcomeCode === 'GLASS_SMUDGE') {
    spawnCallout(callPos, `SQUISH! ${result.peakStressKPa.toFixed(1)} kPa (vs 62 kPa glass) · 0% Broken!`, 'callout-physics harmless', 3.6);
  } else if (result.outcomeCode === 'CAR_BOUNCED') {
    spawnCallout(callPos, `BOING! ${result.peakStressKPa.toFixed(1)} kPa · Taxi Undamaged (Alarm On!)`, 'callout-physics harmless', 3.6);
  } else if (result.outcomeCode === 'HARMLESS_SQUISH') {
    spawnCallout(callPos, `FWOMP! ${result.peakStressKPa.toFixed(1)} kPa · Foam Squished ${(result.foamSquishStrain * 100).toFixed(0)}%`, 'callout-physics harmless', 3.4);
  } else if (result.outcomeCode === 'POLE_BENT') {
    spawnCallout(callPos, `TWANG! Pole Bent (${result.peakForceKN.toFixed(1)} kN lateral clip)`, 'callout-physics', 3.2);
  }

  // 5. Organic witness reaction bubble
  if (crowdQuoteCooldown <= 0) {
    crowdQuoteCooldown = 3.6;
    setTimeout(() => {
      const counts = crowd.counts;
      let bucket = 'PANIC';
      if (result.structuralBroken) bucket = 'DESTRUCTIVE';
      else if (counts.cheering > 120) bucket = 'CHEERING';
      else if (counts.filming > 110) bucket = 'FILMING';
      else if (counts.confused > 70) bucket = 'CONFUSED';

      const quotes = CROWD_QUOTES[bucket];
      const quote = quotes[Math.floor(Math.random() * quotes.length)];
      const angle = Math.random() * Math.PI * 2;
      const wPos = new THREE.Vector3(Math.cos(angle) * 19.5, 2.8, Math.sin(angle) * 19.5);
      spawnCallout(wPos, `"${quote}"`, 'callout-crowd', 3.4);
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

  if (prof.isRaining) {
    sunLight.intensity = 1.5;
    sunLight.color.setHex(0xbcd0e6);
    hemiLight.intensity = 0.72;
    rimLight.intensity = 0.45;
    scene.fog.color.setHex(0x7c8e9e);
    scene.fog.density = 0.0076;
    ambientDust.visible = false;
  } else {
    sunLight.intensity = 3.35;
    sunLight.color.setHex(0xffddb0);
    hemiLight.intensity = 0.92;
    rimLight.intensity = 1.05;
    scene.fog.color.setHex(0xd8c3b0);
    scene.fog.density = 0.0044;
    ambientDust.visible = true;
  }

  updateSpecsHUD(profileKey);

  impactLogEl.innerHTML = '';
  appendImpactLog('System', {
    targetLabel: prof.shortName,
    summary: prof.subtitle,
    structuralBroken: false,
    damageLevel: 0,
  });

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

function toggleCleanCinema() {
  document.body.classList.toggle('clean-cinema');
}

document.getElementById('cinema-btn').addEventListener('click', toggleCleanCinema);
document.getElementById('restore-hud-btn').addEventListener('click', toggleCleanCinema);
window.addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H') toggleCleanCinema();
});

const labPanel = document.getElementById('lab-panel');
const collapseBtn = document.getElementById('collapse-btn');
document.getElementById('lab-header').addEventListener('click', () => {
  labPanel.classList.toggle('collapsed');
  collapseBtn.textContent = labPanel.classList.contains('collapsed') ? '▸' : '▾';
});

// Grabbing OrbitControls manually releases Cinema Director so user always has instant manual control
controls.addEventListener('start', () => {
  camTransition = null;
  if (activeCamMode === 'director') {
    activeCamMode = 'manual';
    document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('active'));
  }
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

  const headlineBox = document.getElementById('crowd-headline');
  const headlineText = document.getElementById('headline-text');
  headlineBox.className = 'crowd-headline';

  if (c.panic >= c.confused && c.panic >= c.filming && c.panic >= c.cheering) {
    if (city.damageStats.windowsBroken > 0 || city.damageStats.carsCrushed > 0) {
      headlineText.textContent = 'GENUINE PANIC: Heavy impacts shattering glass & crushing cars — crowd evacuating!';
    } else {
      headlineText.textContent = 'INITIAL PANIC: 420 pedestrians fleeing two 80-foot titans clashing in Midtown!';
    }
  } else if (c.cheering >= c.filming && c.cheering >= c.confused) {
    headlineBox.classList.add('state-cheering');
    headlineText.textContent = 'CHEERING & LAUGHING: Zero structural damage — downtown realizes they\'re harmless polyfoam titans!';
  } else if (c.filming >= c.confused) {
    headlineBox.classList.add('state-filming');
    headlineText.textContent = 'PHONES OUT 📱: Pedestrians rushing back toward the curb to film the 80ft plush wrestling match!';
  } else {
    headlineBox.classList.add('state-confused');
    headlineText.textContent = 'STUNNED CONFUSION: Skyscraper glass survived a direct 80ft slam with only a fleece smudge?!';
  }

  const dmg = city.damageStats;
  const setDmg = (rowId, valId, val, dangerThreshold = 1, fmt = (v) => String(v)) => {
    document.getElementById(valId).textContent = fmt(val);
    const row = document.getElementById(rowId);
    row.className = 'dmg-row ' + (val >= dangerThreshold ? 'danger' : (val > 0 ? 'warn' : 'zero'));
  };

  setDmg('row-windows', 'dmg-windows', dmg.windowsBroken, 1);
  setDmg('row-cars', 'dmg-cars', dmg.carsCrushed, 1);
  document.getElementById('dmg-smudges').textContent = dmg.fleeceSmudges;
  document.getElementById('dmg-alarms').textContent = dmg.carAlarmsTriggered;
  document.getElementById('dmg-poles').textContent = dmg.lamppostsBent + dmg.lamppostsSnapped;
  document.getElementById('dmg-props').textContent = dmg.propsToppled;
  document.getElementById('dmg-fuzz').textContent = `${dmg.fuzzShedKg.toFixed(1)} kg`;
}

// ---- 7. MAIN CINEMA ANIMATION LOOP ----
const clock = new THREE.Clock();
let elapsed = 0;
const liveFocus = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, clock.getDelta());

  // Subtle blockbuster bullet-time micro-slow-mo on massive impacts!
  let timeScale = 1.0;
  if (slowMoTimer > 0) {
    slowMoTimer = Math.max(0, slowMoTimer - rawDt);
    timeScale = 0.42;
  }
  const dt = rawDt * timeScale;
  elapsed += dt;
  crowdQuoteCooldown = Math.max(0, crowdQuoteCooldown - rawDt);

  // Smoothly track the focal point of the fight (especially mid-air throws!)
  battle.getActionFocusPoint(liveFocus);
  smoothedFocus.lerp(liveFocus, Math.min(1, rawDt * 4.2));

  if (camTransition) {
    camTransition.t = Math.min(1, camTransition.t + rawDt * 1.4);
    const ease = 1 - Math.pow(1 - camTransition.t, 3);
    camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
    controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
    camera.fov = THREE.MathUtils.lerp(camTransition.startFov, camTransition.endFov, ease);
    camera.updateProjectionMatrix();
    if (camTransition.t >= 1) camTransition = null;
  } else if (activeCamMode === 'director') {
    const shot = DIRECTOR_SHOTS[directorShotIdx];
    directorShotTimer += rawDt;

    // Smooth cinematic dolly glide + delicate documentary handheld micro-sway
    camera.position.addScaledVector(shot.dollyVel, rawDt);
    const swayX = Math.sin(elapsed * 1.45) * 0.08;
    const swayY = Math.cos(elapsed * 1.1) * 0.06;
    controls.target.set(smoothedFocus.x + swayX, smoothedFocus.y + swayY, smoothedFocus.z);

    if (directorShotTimer >= shot.duration) {
      applyDirectorShot(directorShotIdx + 1);
    }
  }

  controls.update();

  // Gentle golden-hour dust mote drift
  if (ambientDust.visible) {
    ambientDust.rotation.y += dt * 0.015;
  }

  // Impact camera micro-shake (temporarily applied during render so OrbitControls never drifts)
  const shakeOffset = new THREE.Vector3();
  if (cameraShake > 0.005) {
    cameraShake *= Math.exp(-8.5 * rawDt);
    shakeOffset.set(
      (Math.random() - 0.5) * cameraShake * 0.9,
      (Math.random() - 0.5) * cameraShake * 0.9,
      (Math.random() - 0.5) * cameraShake * 0.6
    );
    camera.position.add(shakeOffset);
  }

  battle.update(dt, elapsed);
  city.update(dt, elapsed);
  crowd.update(dt, elapsed, battle.puppets);
  updateCallouts(rawDt);

  hudAccum += rawDt;
  if (hudAccum >= 0.16) {
    hudAccum = 0;
    updateTelemetryHUD();
  }

  if (composer) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }

  if (shakeOffset.lengthSq() > 0) {
    camera.position.sub(shakeOffset);
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) composer.setSize(window.innerWidth, window.innerHeight);
  if (bloomPass) bloomPass.resolution.set(window.innerWidth, window.innerHeight);
});

animate();
