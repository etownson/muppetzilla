import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { createDaySkyTexture } from './scene/textures.js';
import { Atmosphere } from './scene/atmosphere.js';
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
function pixelRatio() {
  return Math.min(window.devicePixelRatio,1.25,Math.sqrt(2400000/(innerWidth*innerHeight)));
}
renderer.setPixelRatio(pixelRatio());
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
scene.backgroundIntensity = 1.55;
scene.environmentIntensity = 0.53;
pmrem.dispose();
scene.fog = new THREE.FogExp2(0x936e78, 0.0068); // Warm late-afternoon urban haze

// Low-angle diagonal golden-hour key sunlight casting dramatic long shadows
const sunLight = new THREE.DirectionalLight(0xff9d4c, 4.5);
sunLight.position.set(-10, 32, -71);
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
const hemiLight = new THREE.HemisphereLight(0x90bcff, 0x855562, 1.1);
scene.add(hemiLight);

// Dramatic warm rim-backlight to catch shaggy Antron fleece silhouettes
const rimLight = new THREE.DirectionalLight(0xffecd9, 1.55);
rimLight.position.set(15, 28, 46);
scene.add(rimLight);

// Floating golden-hour sunlit dust & ambient lint motes in the urban canyon
const dustCount = 440;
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
  size: 0.085,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});
const ambientDust = new THREE.Points(dustGeo, dustMat);
scene.add(ambientDust);

// ---- 2. CAMERA, ORBIT CONTROLS & BLOCKBUSTER CINEMA DIRECTOR ----
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.25, 450);

// The mirror uses the default layer. Keep fine fibers and particles in
// the main view only, where they survive rasterization.
camera.layers.enable(1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.9;
controls.minDistance = 8;
controls.maxDistance = 100;
controls.enablePan = false;
camera.position.set(0,4,36);

// Post-processing pipeline (subtle filmic bloom on glass glints, car alarms, & smartphones!)
let composer = null;
let bloomPass = null;
try {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.28, // Subtle cinema bloom strength
    0.45, // Soft radius
    0.79  // Only bright specular glints, headlights, & screens bloom
  );
  composer.addPass(bloomPass);
  const grade = new OutputPass();
  grade.material.fragmentShader = grade.material.fragmentShader.replace(/}\s*$/, `
    vec3 c = gl_FragColor.rgb;
    float lum = dot(c,vec3(0.2126,0.7152,0.0722));
    c = mix(vec3(lum), c, 1.22);
    c = (c-0.43)*1.095 + 0.43;
    c += vec3(-0.014,0.012,0.032)*(1.0-smoothstep(0.1,0.56,lum));
    float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(0.06711,0.00584))));
    gl_FragColor.rgb = c + (grain-0.5)*0.026;
  }`);
  composer.addPass(grade);
} catch (_) {
  composer = null;
}

const presets = {
  street: [3, 2.6, 39],
  tower: [-14, 21, 37],
  helicopter: [12, 47, 37],
};
const shots = [
  [-5, 4.4, 36, 1.1], [11, 13, 40, -1.3], [-10, 3.6, 39, 1.6],
  [7, 29, 34, -1.4], [-3, 8, 36, 1.2], [12, 6, 38, -1.6],
];
const $ = id => document.getElementById(id);
const moves = [...document.querySelectorAll('.action-btn')];
const camButtons = [...document.querySelectorAll('.cam-btn')];
let mode = 'director', lastAction, shotTime = 0, shotIndex = -1;
let trackingThrow = false;
let paused = false, rate = 1, shake = 0, hitTime = 0, elapsed = 0;
const focus = new THREE.Vector3();
const offset = new THREE.Vector3();

function setMode(next) {
  mode = next;
  const button = camButtons.find(b => b.dataset.cam === next);
  $('cam-menu').querySelector('span').textContent = button?.textContent || 'Orbit';
  for (const b of camButtons) b.classList.toggle('active', b === button);
  if (next !== 'manual') {
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
  }
  toggleMenu(false);
  shotTime = 0;
}

function frameAction(dt) {
  const act = battle.currentAction;
  if (act !== lastAction) {
    lastAction = act;
    shotTime = 0;
    shotIndex = (shotIndex + 1) % shots.length;
    for (const b of moves) {
      b.classList.toggle('active',b.dataset.action === act.type);
      b.classList.remove('queued');
      b.setAttribute('aria-pressed',String(b.dataset.action === act.type));
    }
  }
  if (mode === 'manual') return;
  // Cut on motion. Watch the thrown fighter reach the tower from a
  // cross-street angle, then return to the two-shot on the first bounce.
  const follow = mode === 'director' && act.type === 'OVERHEAD_HURL'
    && battle.actionTimer > 2.51 && act.victim.physicsMode === 'airborne'
    && act.victim.groundBounceCount === 0;
  if (follow !== trackingThrow) {
    trackingThrow = follow;
    shotTime = 0;
  }
  // See across the carried body instead of looking straight at the soles.
  if (mode === 'director' && act.type === 'SUPLEX_BODY_SLAM') {
    const t = battle.actionTimer;
    const { attacker, victim, sign } = act;
    const drop = THREE.MathUtils.smoothstep(t,2.25,3.2);
    const rise = THREE.MathUtils.smoothstep(t,0.65,1.6) - drop;
    focus.lerpVectors(attacker.root.position,victim.root.position,0.5);
    // The head extends well past the centre of mass on a back landing.
    const reach = victim.getHeadWorldPos().x - victim.root.position.x;
    focus.x += 0.48 * reach * drop;
    focus.y = 13.5 + 3.1*rise - 1.4*drop;
    const blend = shotTime === 0 ? 1 : 1 - Math.exp(-dt*8);
    controls.target.lerp(focus,blend);
    camera.position.lerp(new THREE.Vector3(sign*(17.5 - 4*drop),10 + 4*rise,36),blend);
    const distance = camera.position.distanceTo(controls.target);
    const gap = attacker.root.position.distanceTo(victim.root.position);
    const span = Math.max(39 + 4*rise + 2*drop, (gap + 19 + 6*drop)/camera.aspect);
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(span/(2*distance)));
    camera.fov += (fov - camera.fov) * blend;
    camera.updateProjectionMatrix();
    shotTime += dt;
    return;
  }
  // Look down the open street past the punching shoulder, keeping the
  // corner and the point of contact clear of the other fighter.
  if (mode === 'director' && act.type === 'BUILDING_HAYMAKER') {
    const p = act.attacker;
    // Swing out over the cross street so the extended arm and the opening
    // in the facade stay beside the fighter's silhouette through the recoil.
    const swing = THREE.MathUtils.smoothstep(battle.actionTimer,0,1.35);
    focus.copy(p.root.position);
    focus.x -= act.sign*(3.2 + swing*1.6);
    focus.y = 13.8 + swing*1.2;
    focus.z -= 3;
    controls.target.lerp(focus, shotTime === 0 ? 1 : 1-Math.exp(-dt*5));
    camera.position.set(-act.sign * (20.5+13*swing), 8 + shotTime*0.55, 15 + 0.56*p.root.position.z);
    const distance = camera.position.distanceTo(controls.target);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(40-6*swing,30/camera.aspect)/(2*distance)));
    camera.updateProjectionMatrix();
    shotTime += dt;
    return;
  }
  if (follow) {
    const victim = act.victim;
    focus.copy(victim.root.position);
    focus.y = victim.comY;
    controls.target.lerp(focus,shotTime === 0 ? 1 : 1 - Math.exp(-dt * 10));
    camera.position.set(act.sign * (4 + shotTime*3),10 + shotTime*2,12);
    const distance = camera.position.distanceTo(controls.target);
    const span = Math.max(34,33 / camera.aspect);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(span/(2*distance)));
    camera.updateProjectionMatrix();
    shotTime += dt;
    return;
  }
  const [a,b] = battle.puppets;
  // Return to the thrower's open side so their back cannot obscure
  // the landing down the avenue.
  const landing = act.type === 'OVERHEAD_HURL' && battle.actionTimer > 2.51;
  const shot = landing ? [14 * act.sign, 18, 38, -act.sign] : shots[shotIndex];
  const [x,y,z,truck = 0] = presets[mode] || shot;
  const high = Math.max(a.comY,b.comY);
  const lift = Math.max(0,high - 13);
  const gap = Math.abs(a.root.position.x - b.root.position.x);
  const centreX = (a.root.position.x + b.root.position.x) * 0.5;
  const centreZ = (a.root.position.z + b.root.position.z) * 0.5;
  const low = y < 7;
  const height = (low ? 12.85 : 12.9) + lift * 0.45;
  focus.set(centreX,height,centreZ);
  const blend = shotTime === 0 ? 1 : 1 - Math.exp(-dt*5.3);
  controls.target.lerp(focus,blend);
  const reach = Math.max(...battle.puppets.map(p => Math.abs(p.getHeadWorldPos().x - centreX)));
  const horizontalSpan = Math.max(gap + 19,reach*2 + 15) + Math.abs(a.root.position.z - b.root.position.z)*0.18;
  const fit = Math.max(1,horizontalSpan / (36 * camera.aspect));
  const separation = Math.abs(a.root.position.z - b.root.position.z);
  const wide = Math.max(lift * 0.94, (gap - 20) * 0.54, 0) + 0.36*separation;
  const drift = truck * Math.min(shotTime,8);
  const dolly = mode === 'director' ? 3.6 * Math.sin(Math.min(shotTime,5)*0.64) : 0;
  camera.position.set(THREE.MathUtils.clamp(x + drift + controls.target.x*0.48,-15,15),
    y + Math.sin(shotTime*0.92)*0.21 + lift*0.15,
    z + controls.target.z - dolly);
  const dist = camera.position.distanceTo(controls.target);
  const span = Math.max((low ? 36.5 : 38.5) + wide - dolly*0.42,36 * fit);
  // Preserve horizontal framing on phones without driving through buildings.
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(span / (2 * dist)));
  camera.fov += (fov - camera.fov) * blend;
  camera.updateProjectionMatrix();
  shotTime += dt;
}

let showCallouts = false;
const activeCallouts = [];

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
const impactLogEl = $('impact-log');

function appendImpactLog(puppetName,result) {
  const entry = document.createElement('div');
  entry.className = 'log-entry' + (result.structuralBroken ? ' destructive' : '');
  entry.innerHTML = `<div class="log-title">${puppetName.split(' ')[0]} → ${result.targetLabel}</div>
    <div class="log-detail">${result.summary}</div>`;
  impactLogEl.prepend(entry);
  while (impactLogEl.children.length > 8) impactLogEl.lastChild.remove();
}

const crowd = new CrowdSystem(scene, city, (puppet,pos,impact) => appendImpactLog(puppet.name,impact));
const battle = new MuppetBattleDirector(scene,city,({puppet,worldPos,result,eventTag}) => {
  const pan = THREE.MathUtils.clamp(worldPos.clone().project(camera).x,-1,1);
  if (!result) {
    sound.playLaunchWhoosh(eventTag === 'LAUNCH_WHOOSH',pan);
    return;
  }
  crowd.observeImpact(worldPos,result);
  sound.playImpact(result,pan,eventTag);
  atmosphere.burst(worldPos,result);
  const weight = result.visualSpectacle * (result.structuralBroken ? 1.35 : 1);
  shake = Math.max(shake, weight * (eventTag === 'JAB' ? 0.16 : 0.56));
  if (eventTag !== 'JAB' && eventTag !== 'POLE_CLIP') hitTime = 0.32;
  appendImpactLog(puppet.name,result);
  spawnCallout(worldPos.clone().add(new THREE.Vector3(0,2.4,0)),
    `${result.peakStressKPa.toFixed(1)} kPa · ${Math.round(result.kineticEnergyKJ)} kJ`, 'impact', 1.8);
});
battle.onStep = (point, weight) => {
  const pan = THREE.MathUtils.clamp(point.clone().project(camera).x,-1,1);
  sound.playStep(pan, weight);
  shake = Math.max(shake, 0.048 * weight);
};
const atmosphere = new Atmosphere(scene,city,battle.puppets);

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

  const prof = MATERIAL_PROFILES[profileKey];

  document.querySelectorAll('.profile-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.profile === profileKey);
  });

  city.resetDamage();
  atmosphere.reset();
  city.setRaining(prof.isRaining);
  battle.setMaterialProfile(profileKey);
  crowd.setMaterialProfile(profileKey);

  scene.backgroundIntensity = prof.isRaining ? 0.48 : 1.55;
  scene.backgroundRotation.y = prof.isRaining ? Math.PI / 2 : 0;
  scene.backgroundBlurriness = prof.isRaining ? 0.44 : 0;
  sound.raining = prof.isRaining;
  if (prof.isRaining) {
    sunLight.intensity = 1.5;
    sunLight.color.setHex(0xbcd0e6);
    hemiLight.intensity = 1.22;
    rimLight.intensity = 1.26;
    scene.fog.color.setHex(0x7c8e9e);
    scene.fog.density = 0.0076;
    ambientDust.visible = false;
  } else {
    sunLight.intensity = 4.5;
    sunLight.color.setHex(0xff9d4c);
    hemiLight.intensity = 1.1;
    rimLight.intensity = 1.55;
    scene.fog.color.setHex(0x936e78);
    scene.fog.density = 0.0068;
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

function toggleMenu(open) {
  $('cameras').hidden = !open;
  $('cam-menu').setAttribute('aria-expanded',String(open));
}
function toggleLab(open) {
  $('lab-panel').hidden = !open;
  $('lab-btn').setAttribute('aria-expanded',String(open));
  if (open) updateTelemetryHUD();
}
function toggleClean() {
  toggleMenu(false);
  toggleLab(false);
  document.body.classList.toggle('clean-cinema');
}
function togglePause() {
  paused = !paused;
  $('pause').setAttribute('aria-pressed',String(paused));
  $('pause').setAttribute('aria-label',paused ? 'Play' : 'Pause');
  $('pause').title = paused ? 'Play (Space)' : 'Pause (Space)';
  sound.setPaused(paused);
}
$('lab-btn').onclick = () => toggleLab($('lab-panel').hidden);
$('collapse-btn').onclick = () => toggleLab(false);
$('cam-menu').onclick = () => toggleMenu($('cameras').hidden);
$('cinema-btn').onclick = $('restore-hud-btn').onclick = toggleClean;
$('pause').onclick = togglePause;
$('speed').onclick = () => {
  rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : rate === 0.25 ? 1.5 : 1;
  $('speed').textContent = rate + '×';
};
$('sound-btn').onclick = () => {
  const on = sound.toggle();
  $('sound-btn').setAttribute('aria-pressed',String(on));
  $('sound-btn').querySelector('span').textContent = on ? 'Sound on' : 'Sound off';
};
$('callouts-btn').onclick = () => {
  showCallouts = !showCallouts;
  $('callouts-btn').setAttribute('aria-pressed',String(showCallouts));
  $('callouts-btn').textContent = 'Impact labels ' + (showCallouts ? 'on' : 'off');
};
for (const button of camButtons) button.onclick = () => setMode(button.dataset.cam);
for (const button of moves) button.onclick = () => {
  if (paused) togglePause();
  battle.queueManualAction(button.dataset.action);
  for (const b of moves) b.classList.toggle('queued',battle.queued === b.dataset.action);
};
window.addEventListener('pointerdown',e => {
  if (!e.target.closest('.camera')) toggleMenu(false);
  if (!e.target.closest('aside,#lab-btn')) toggleLab(false);
});
window.addEventListener('keydown',e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  const key = e.key.toLowerCase();
  if (key === 'h') toggleClean();
  if (key === 'm') $('sound-btn').click();
  if (key === 's') $('speed').click();
  if (key === 'l') $('lab-btn').click();
  if (key === 'c') setMode(camButtons[(camButtons.findIndex(b => b.dataset.cam === mode)+1)%camButtons.length].dataset.cam);
  if (key === 'escape') {
    toggleMenu(false);
    toggleLab(false);
    document.body.classList.remove('clean-cinema');
  }
  if (key === ' ') { e.preventDefault(); togglePause(); }
  if (/^[1-6]$/.test(key)) moves[Number(key)-1].click();
});
controls.addEventListener('start',() => setMode('manual'));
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
const step = 1/90;
let accumulator = 0;
let realTime = 0;
function animate() {
  requestAnimationFrame(animate);
  const raw = Math.min(0.1,clock.getDelta());
  const dt = paused ? 0 : raw;
  realTime += dt;
  const scale = 1 - 0.82 * THREE.MathUtils.smoothstep(hitTime,0,0.23);
  hitTime = Math.max(0,hitTime - dt);
  accumulator += dt * scale * rate;
  let simulated = 0;
  while (accumulator >= step) {
    elapsed += step;
    simulated += step;
    battle.update(step,elapsed);
    city.update(step,elapsed);
    atmosphere.update(step);
    accumulator -= step;
  }
  if (simulated) crowd.update(simulated,elapsed,battle.puppets);
  frameAction(simulated);
  controls.update();
  if (mode === 'manual' && camera.position.y < 1.1) {
    camera.position.y = 1.1;
    camera.lookAt(controls.target);
  }
  ambientDust.rotation.y += simulated*0.015;
  shake *= Math.exp(-6.2*dt);
  offset.set(Math.sin(realTime*68),Math.cos(realTime*55),Math.sin(realTime*43)).multiplyScalar(shake);
  camera.position.add(offset);
  camera.updateMatrixWorld();
  updateCallouts(simulated);
  hudAccum += dt;
  if (hudAccum > 0.18 && !$('lab-panel').hidden) {
    updateTelemetryHUD();
    hudAccum = 0;
  }
  if (composer) composer.render();
  else renderer.render(scene,camera);
  camera.position.sub(offset);
}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  shotTime = 0;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(window.innerWidth,window.innerHeight);
  composer?.setPixelRatio(pixelRatio());
  composer?.setSize(window.innerWidth,window.innerHeight);
});
animate();
