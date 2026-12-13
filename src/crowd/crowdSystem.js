import * as THREE from 'three';
import { solveImpact } from '../physics/muppetPhysics.js';

/**
 * Populous downtown crowd simulation (420 articulated pedestrians via InstancedMesh).
 *
 * Every pedestrian maintains an individual belief state (perceivedThreat, state) updated
 * directly by the REAL physics damage outcomes of impacts they witness.
 *
 * States:
 *   - PANIC    : Sprinting away from the 80ft monsters, arms raised in terror
 *   - CONFUSED : Stopping mid-run, turning back to stare in disbelief at undamaged buildings/cars
 *   - FILMING  : Edging closer to the curb, holding glowing smartphones aloft to record the brawl
 *   - CHEERING : Jumping, pumping fists, laughing, waving at the giant soft-foam Muppets
 *   - BOOPED   : Gently tumbled backward like hitting a giant bouncy castle, then gets right back up!
 */

const CROWD_COUNT = 420;

const SKIN_TONES = [0xf5d0b5, 0xe8b996, 0xd49a6a, 0xaf7449, 0x825032, 0x5c3723];
const JACKET_COLORS = [
  0x243447, 0x3b424c, 0x8a2b2b, 0x2a5c45, 0xc78f24, 0x473959,
  0x22252a, 0x6b727a, 0x1e4d7a, 0xb84a27, 0xd4cec2, 0x3d5266,
  0x9c3358, 0x526942,
];
const PANTS_COLORS = [0x1c222b, 0x2c3440, 0x3a3733, 0x222226, 0x454c54, 0x2d3b4d];

export class CrowdSystem {
  constructor(scene, city, onBoopCallback) {
    this.scene = scene;
    this.city = city;
    this.onBoop = onBoopCallback;
    this.profileKey = 'authentic';

    this.agents = [];
    this.counts = { panic: CROWD_COUNT, confused: 0, filming: 0, cheering: 0 };
    this.boopCooldown = 0;

    this._initInstancedMeshes();
    this._spawnPedestrians();
  }

  _initInstancedMeshes() {
    // Articulated human parts (realistic 1.72m average height!)
    const headGeo = new THREE.SphereGeometry(0.145, 8, 6);
    const torsoGeo = new THREE.BoxGeometry(0.42, 0.62, 0.24);
    const limbGeo = new THREE.BoxGeometry(0.13, 0.56, 0.13);
    limbGeo.translate(0, -0.24, 0); // Pivot at shoulder / hip!
    const phoneGeo = new THREE.BoxGeometry(0.11, 0.19, 0.025);

    const stdMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
    const phoneMat = new THREE.MeshBasicMaterial({ color: 0x8fe4ff }); // Bright glowing smartphone screen!

    this.headMesh = new THREE.InstancedMesh(headGeo, stdMat, CROWD_COUNT);
    this.torsoMesh = new THREE.InstancedMesh(torsoGeo, stdMat, CROWD_COUNT);
    this.leftArmMesh = new THREE.InstancedMesh(limbGeo, stdMat, CROWD_COUNT);
    this.rightArmMesh = new THREE.InstancedMesh(limbGeo, stdMat, CROWD_COUNT);
    this.leftLegMesh = new THREE.InstancedMesh(limbGeo, stdMat, CROWD_COUNT);
    this.rightLegMesh = new THREE.InstancedMesh(limbGeo, stdMat, CROWD_COUNT);
    this.phoneMesh = new THREE.InstancedMesh(phoneGeo, phoneMat, CROWD_COUNT);

    for (const m of [
      this.headMesh, this.torsoMesh, this.leftArmMesh,
      this.rightArmMesh, this.leftLegMesh, this.rightLegMesh,
    ]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.scene.add(m);
    }
    this.phoneMesh.frustumCulled = false;
    this.scene.add(this.phoneMesh);

    // Reusable matrix helpers (zero GC churn per frame!)
    this._dummy = new THREE.Object3D();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  _isInsideBuilding(x, z, margin = 1.0) {
    for (const b of this.city.buildings) {
      if (
        Math.abs(x - b.x) < b.halfW + margin &&
        Math.abs(z - b.z) < b.halfD + margin
      ) {
        return true;
      }
    }
    return false;
  }

  _spawnPedestrians() {
    const color = new THREE.Color();

    for (let i = 0; i < CROWD_COUNT; i++) {
      // Spawn densely on the 4 corner sidewalks, SE cafe plaza, crosswalks, and avenues
      let x = 0;
      let z = 0;
      let attempts = 0;
      while (attempts < 40) {
        attempts++;
        const zone = i % 6;
        if (zone < 4) {
          // Wide sidewalks hugging the 4 intersection corners (16m..22m from center)
          const sx = zone % 2 === 0 ? -1 : 1;
          const sz = zone < 2 ? -1 : 1;
          if (Math.random() < 0.5) {
            x = sx * (16.4 + Math.random() * 5.2);
            z = sz * (16.4 + Math.random() * 24.0);
          } else {
            x = sx * (16.4 + Math.random() * 24.0);
            z = sz * (16.4 + Math.random() * 5.2);
          }
        } else if (zone === 4) {
          // Crosswalks & intersection perimeter!
          const angle = Math.random() * Math.PI * 2;
          const r = 11.5 + Math.random() * 7.5;
          x = Math.cos(angle) * r;
          z = Math.sin(angle) * r;
        } else {
          // SE coffee plaza & avenue crowds
          x = 17.0 + Math.random() * 9.0;
          z = 17.0 + Math.random() * 9.0;
        }
        if (!this._isInsideBuilding(x, z, 1.1)) break;
      }

      const heightScale = 0.90 + Math.random() * 0.20;
      const agent = {
        x,
        z,
        y: 0.18,
        vx: 0,
        vz: 0,
        rotY: Math.atan2(-x, -z),
        heightScale,
        walkPhase: Math.random() * Math.PI * 2,
        // Everyone starts terrified by two 80-foot monsters towering over downtown!
        perceivedThreat: 0.84 + Math.random() * 0.16,
        boldness: Math.random(), // Individual variance (some pull phones out sooner!)
        state: 'PANIC',
        boopTimer: 0,
        tumbleAngle: 0,
        preferredRingDist: 14.5 + Math.random() * 9.5,
        wanderAngle: Math.random() * Math.PI * 2,
        jumpPhase: Math.random() * Math.PI * 2,
      };
      this.agents.push(agent);

      // Assign varied realistic clothing & skin tones
      color.setHex(SKIN_TONES[i % SKIN_TONES.length]);
      this.headMesh.setColorAt(i, color);

      color.setHex(JACKET_COLORS[i % JACKET_COLORS.length]);
      this.torsoMesh.setColorAt(i, color);
      this.leftArmMesh.setColorAt(i, color);
      this.rightArmMesh.setColorAt(i, color);

      color.setHex(PANTS_COLORS[i % PANTS_COLORS.length]);
      this.leftLegMesh.setColorAt(i, color);
      this.rightLegMesh.setColorAt(i, color);
    }

    this.headMesh.instanceColor.needsUpdate = true;
    this.torsoMesh.instanceColor.needsUpdate = true;
    this.leftArmMesh.instanceColor.needsUpdate = true;
    this.rightArmMesh.instanceColor.needsUpdate = true;
    this.leftLegMesh.instanceColor.needsUpdate = true;
    this.rightLegMesh.instanceColor.needsUpdate = true;
  }

  setMaterialProfile(profileKey) {
    this.profileKey = profileKey;
    // When user switches material mode, reset crowd suspicion slightly so they re-evaluate live from new physics!
    for (const a of this.agents) {
      if (profileKey === 'denseKaiju') {
        a.perceivedThreat = Math.max(a.perceivedThreat, 0.78);
      } else if (profileKey === 'waterlogged') {
        a.perceivedThreat = Math.max(a.perceivedThreat, 0.58);
      } else {
        a.perceivedThreat = 0.85 + Math.random() * 0.15;
      }
    }
  }

  /**
   * CORE FEEDBACK LOOP:
   * Called whenever the physics engine resolves an impact.
   * Pedestrians within sight radius compare the terrifying 80ft visual spectacle against
   * the ACTUAL physical damage done to update their personal threat assessment!
   */
  observeImpact(worldPos, impactResult) {
    const sightRadius = 52;
    const { damageLevel, structuralBroken, visualSpectacle, outcomeCode } = impactResult;

    for (const a of this.agents) {
      const dist = Math.hypot(a.x - worldPos.x, a.z - worldPos.z);
      if (dist > sightRadius) continue;

      const closeness = 1 - dist / sightRadius;

      if (structuralBroken || damageLevel >= 0.30) {
        // REAL DESTRUCTION OCCURRED! Shattered glass, crushed taxis, cracked concrete -> GENUINE PANIC!
        const terrorJump = (0.45 + damageLevel * 0.55) * (0.45 + closeness * 0.55);
        a.perceivedThreat = Math.min(1.0, a.perceivedThreat + terrorJump);
      } else if (damageLevel >= 0.14) {
        // Moderate minor damage (bent lamppost or dented car hood) -> cautious uncertainty
        a.perceivedThreat = THREE.MathUtils.clamp(
          a.perceivedThreat + (0.42 - a.perceivedThreat) * 0.25 * closeness,
          0.25,
          0.85
        );
      } else if (visualSpectacle > 0.35) {
        // HUGE 80-foot slam with ~ZERO actual structural damage! (Dry Muppet foam squished flat!)
        // People visibly realize: "WAIT A SECOND... THEY'RE GIANT PLUSH PUPPETS!!"
        const comedyDrop = (0.24 + a.boldness * 0.18) * (0.35 + closeness * 0.65);
        a.perceivedThreat = Math.max(0.02, a.perceivedThreat - comedyDrop);

        // If it was a harmless taxi bounce or giant fleece smudge on glass, even funnier realization!
        if (outcomeCode === 'GLASS_SMUDGE' || outcomeCode === 'CAR_BOUNCED' || outcomeCode === 'MUPPET_BOUNCE') {
          a.perceivedThreat = Math.max(0.0, a.perceivedThreat - 0.08 * closeness);
        }
      }
    }
  }

  update(dt, time, puppets) {
    this.boopCooldown = Math.max(0, this.boopCooldown - dt);

    let cPanic = 0;
    let cConfused = 0;
    let cFilming = 0;
    let cCheering = 0;

    // Average center of the giant Muppet brawl
    const brawlX = (puppets[0].root.position.x + puppets[1].root.position.x) * 0.5;
    const brawlZ = (puppets[0].root.position.z + puppets[1].root.position.z) * 0.5;

    const d = this._dummy;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];

      // Determine nearest puppet
      let nearP = puppets[0];
      let minDistSq = Infinity;
      for (const p of puppets) {
        const dx = a.x - p.root.position.x;
        const dz = a.z - p.root.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minDistSq) {
          minDistSq = d2;
          nearP = p;
        }
      }
      const distNear = Math.sqrt(minDistSq);

      // Direct physical foot/body collision check (only when puppet is near street level, not soaring overhead!)
      if (a.boopTimer <= 0 && distNear < 4.4 && nearP.comY < 14.5) {
        const pushDirX = (a.x - nearP.root.position.x) / Math.max(distNear, 0.1);
        const pushDirZ = (a.z - nearP.root.position.z) / Math.max(distNear, 0.1);

        const impact = solveImpact({
          profileKey: this.profileKey,
          bodyPart: 'foot',
          targetType: 'pedestrian',
          impactSpeedMS: 5.5 + nearP.vel.length(),
          contactAreaM2: 3.0,
        });

        a.boopTimer = 1.65;
        a.vx = pushDirX * (impact.structuralBroken ? 9.5 : 5.2);
        a.vz = pushDirZ * (impact.structuralBroken ? 9.5 : 5.2);

        if (impact.outcomeCode === 'PILLOW_BOOP') {
          // Harmless plush cushion boop -> immediate realization that they're soft foam!
          a.perceivedThreat = Math.min(a.perceivedThreat, 0.12);
          this.city.spawnLintBurst(new THREE.Vector3(a.x, 1.1, a.z), new THREE.Color(nearP.primaryColor).getHex(), 6);
        } else {
          a.perceivedThreat = 1.0;
        }

        if (this.boopCooldown <= 0 && this.onBoop) {
          this.boopCooldown = 2.6;
          this.onBoop(nearP, new THREE.Vector3(a.x, 1.0, a.z), impact);
        }
      }

      // Social contagion: people notice nearby crowd calming down or panicking
      // Plus gentle natural decay if watching harmless antics
      if (a.boopTimer > 0) {
        a.boopTimer -= dt;
        a.state = 'BOOPED';
        a.vx *= Math.exp(-3.2 * dt);
        a.vz *= Math.exp(-3.2 * dt);
        a.tumbleAngle = Math.sin(Math.min(1, a.boopTimer / 1.65) * Math.PI) * 1.35;
      } else {
        a.tumbleAngle *= Math.exp(-8 * dt);

        // Classify psychological state from live physics-driven perceivedThreat
        if (a.perceivedThreat > 0.62) {
          a.state = 'PANIC';
          cPanic++;
        } else if (a.perceivedThreat > 0.36) {
          a.state = 'CONFUSED';
          cConfused++;
        } else if (a.perceivedThreat > 0.16) {
          a.state = 'FILMING';
          cFilming++;
        } else {
          a.state = 'CHEERING';
          cCheering++;
        }

        // Steering behavior based on state!
        let goalVx = 0;
        let goalVz = 0;
        const toBrawlX = brawlX - a.x;
        const toBrawlZ = brawlZ - a.z;
        const distBrawl = Math.hypot(toBrawlX, toBrawlZ) || 1;
        const dirToBrawlX = toBrawlX / distBrawl;
        const dirToBrawlZ = toBrawlZ / distBrawl;

        if (a.state === 'PANIC') {
          // Sprint AWAY from the nearest Muppet down sidewalks/avenues!
          const fleeX = (a.x - nearP.root.position.x) / Math.max(distNear, 0.5);
          const fleeZ = (a.z - nearP.root.position.z) / Math.max(distNear, 0.5);
          const speed = 3.8 + a.boldness * 1.4;
          if (distBrawl < 39) {
            goalVx = fleeX * speed + Math.cos(a.wanderAngle + time) * 0.6;
            goalVz = fleeZ * speed + Math.sin(a.wanderAngle + time) * 0.6;
          } else {
            // Milling anxiously at far edge of block
            goalVx = Math.cos(time * 0.8 + i) * 0.8;
            goalVz = Math.sin(time * 0.8 + i) * 0.8;
          }
        } else if (a.state === 'CONFUSED') {
          // Stop fleeing, slowly turn around and stare back in disbelief
          if (distBrawl > 27) {
            goalVx = dirToBrawlX * 1.1;
            goalVz = dirToBrawlZ * 1.1;
          } else if (distBrawl < 16) {
            goalVx = -dirToBrawlX * 1.0;
            goalVz = -dirToBrawlZ * 1.0;
          }
        } else if (a.state === 'FILMING') {
          // Crowd gathers around a ~15-23m viewing ring and holds phones up!
          const ringError = distBrawl - a.preferredRingDist;
          if (Math.abs(ringError) > 1.8) {
            const sp = THREE.MathUtils.clamp(ringError * 0.45, -2.0, 2.2);
            goalVx = dirToBrawlX * sp;
            goalVz = dirToBrawlZ * sp;
          } else {
            // Slight lateral jostling for a better camera angle
            goalVx = -dirToBrawlZ * Math.sin(time * 0.6 + i) * 0.55;
            goalVz = dirToBrawlX * Math.sin(time * 0.6 + i) * 0.55;
          }
        } else if (a.state === 'CHEERING') {
          // Excited spectators gather closer (~12-19m) to cheer & watch the giant plush fight!
          const cheerDist = a.preferredRingDist * 0.82;
          const ringError = distBrawl - cheerDist;
          if (Math.abs(ringError) > 1.6) {
            const sp = THREE.MathUtils.clamp(ringError * 0.55, -2.2, 2.6);
            goalVx = dirToBrawlX * sp;
            goalVz = dirToBrawlZ * sp;
          }
        }

        a.vx += (goalVx - a.vx) * Math.min(1, dt * 5.0);
        a.vz += (goalVz - a.vz) * Math.min(1, dt * 5.0);
      }

      // Integrate position & slide cleanly around building footprints
      const nextX = THREE.MathUtils.clamp(a.x + a.vx * dt, -43, 43);
      const nextZ = THREE.MathUtils.clamp(a.z + a.vz * dt, -43, 43);

      if (!this._isInsideBuilding(nextX, a.z, 0.9)) {
        a.x = nextX;
      } else {
        a.vx *= -0.4;
      }
      if (!this._isInsideBuilding(a.x, nextZ, 0.9)) {
        a.z = nextZ;
      } else {
        a.vz *= -0.4;
      }

      // Sidewalk curb height vs road asphalt height
      const onSidewalk = Math.abs(a.x) > 16.0 && Math.abs(a.z) > 16.0;
      const groundY = onSidewalk ? 0.18 : 0.0;

      // Facing direction
      const speed = Math.hypot(a.vx, a.vz);
      if (a.state === 'PANIC' && speed > 0.4) {
        a.rotY = Math.atan2(a.vx, a.vz);
      } else {
        // Confused, filming, and cheering crowds all face the 80-foot Muppets!
        a.rotY = Math.atan2(brawlX - a.x, brawlZ - a.z);
      }

      // Walk stride & cheering hop!
      a.walkPhase += dt * (2.5 + speed * 3.1);
      const hop = a.state === 'CHEERING'
        ? Math.max(0, Math.sin(time * 7.2 + a.jumpPhase)) * 0.28
        : Math.abs(Math.sin(a.walkPhase)) * Math.min(0.08, speed * 0.025);

      const s = a.heightScale;
      const baseY = groundY + hop;
      const cosR = Math.cos(a.rotY);
      const sinR = Math.sin(a.rotY);

      const localToWorld = (lx, ly, lz) => {
        // Apply optional tumble lean backward if booped
        const ty = ly * Math.cos(a.tumbleAngle) - lz * Math.sin(a.tumbleAngle);
        const tz = ly * Math.sin(a.tumbleAngle) + lz * Math.cos(a.tumbleAngle);
        return [
          a.x + lx * cosR + tz * sinR,
          baseY + ty * s,
          a.z - lx * sinR + tz * cosR,
        ];
      };

      // 1. Torso
      const [tx, ty, tz] = localToWorld(0, 1.05, 0);
      d.position.set(tx, ty, tz);
      d.rotation.set(-a.tumbleAngle, a.rotY, 0);
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.torsoMesh.setMatrixAt(i, d.matrix);

      // 2. Head (tilted up looking at the 80-ft giants when not panicking!)
      const [hx, hy, hz] = localToWorld(0, 1.54, 0);
      d.position.set(hx, hy, hz);
      const lookUp = a.state === 'PANIC' ? 0 : -0.45;
      d.rotation.set(lookUp - a.tumbleAngle, a.rotY, a.state === 'CONFUSED' ? Math.sin(time * 3 + i) * 0.22 : 0);
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.headMesh.setMatrixAt(i, d.matrix);

      // 3. Arms — EXPRESSIVE BY PSYCHOLOGICAL STATE!
      const swing = Math.sin(a.walkPhase) * Math.min(0.85, speed * 0.28);
      let lArmX = swing;
      let rArmX = -swing;
      let lArmZ = 0.08;
      let rArmZ = -0.08;

      if (a.state === 'PANIC') {
        // Classic arms-thrown-up-in-terror flail!
        lArmX = -2.65 + Math.sin(time * 14 + i) * 0.35;
        rArmX = -2.65 - Math.sin(time * 14 + i) * 0.35;
        lArmZ = 0.38;
        rArmZ = -0.38;
      } else if (a.state === 'CONFUSED') {
        // One hand raised scratching head / gesturing "what?!"
        rArmX = -1.65;
        rArmZ = -0.45;
        lArmX = -0.3;
      } else if (a.state === 'FILMING') {
        // Holding glowing smartphone high and steady aimed up at the 80ft Muppets!
        rArmX = -2.25;
        rArmZ = -0.1;
        lArmX = -1.95;
        lArmZ = 0.18;
      } else if (a.state === 'CHEERING') {
        // Pumping both fists in the air cheering!
        const pump = Math.sin(time * 9.5 + a.jumpPhase) * 0.38;
        lArmX = -2.75 + pump;
        rArmX = -2.75 - pump;
        lArmZ = 0.28;
        rArmZ = -0.28;
      }

      const [lax, lay, laz] = localToWorld(-0.28, 1.32, 0);
      d.position.set(lax, lay, laz);
      d.rotation.order = 'YXZ';
      d.rotation.set(lArmX - a.tumbleAngle, a.rotY, lArmZ);
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.leftArmMesh.setMatrixAt(i, d.matrix);

      const [rax, ray, raz] = localToWorld(0.28, 1.32, 0);
      d.position.set(rax, ray, raz);
      d.rotation.set(rArmX - a.tumbleAngle, a.rotY, rArmZ);
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.rightArmMesh.setMatrixAt(i, d.matrix);

      // 4. Legs
      const [llx, lly, llz] = localToWorld(-0.12, 0.72, 0);
      d.position.set(llx, lly, llz);
      d.rotation.set(-swing - a.tumbleAngle * 0.5, a.rotY, 0);
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.leftLegMesh.setMatrixAt(i, d.matrix);

      const [rlx, rly, rlz] = localToWorld(0.12, 0.72, 0);
      d.position.set(rlx, rly, rlz);
      d.rotation.set(swing - a.tumbleAngle * 0.5, a.rotY, 0);
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.rightLegMesh.setMatrixAt(i, d.matrix);

      // 5. Glowing Smartphone (visible ONLY when in FILMING state!)
      if (a.state === 'FILMING') {
        const [px, py, pz] = localToWorld(0.14, 1.78, 0.36);
        d.position.set(px, py, pz);
        d.rotation.set(-0.52, a.rotY, 0);
        d.scale.set(s, s, s);
      } else {
        d.position.set(0, -100, 0);
        d.scale.set(0.001, 0.001, 0.001);
      }
      d.updateMatrix();
      this.phoneMesh.setMatrixAt(i, d.matrix);
    }

    this.counts.panic = cPanic;
    this.counts.confused = cConfused;
    this.counts.filming = cFilming;
    this.counts.cheering = cCheering;

    this.headMesh.instanceMatrix.needsUpdate = true;
    this.torsoMesh.instanceMatrix.needsUpdate = true;
    this.leftArmMesh.instanceMatrix.needsUpdate = true;
    this.rightArmMesh.instanceMatrix.needsUpdate = true;
    this.leftLegMesh.instanceMatrix.needsUpdate = true;
    this.rightLegMesh.instanceMatrix.needsUpdate = true;
    this.phoneMesh.instanceMatrix.needsUpdate = true;
  }
}
