import * as THREE from 'three';
import { createAntronFleeceTextures } from './textures.js';
import { solveImpact, computeAirGustMS, MATERIAL_PROFILES } from '../physics/muppetPhysics.js';

/**
 * Builds a single hyper-tactile 80-foot (24.38 m) tall Henson/Muppet-style monster puppet
 * with Antron fleece sheen, instanced shaggy fur tufts, split hinged foam mouth + tongue,
 * glossy hollow ping-pong-ball eyes with jiggling pupils, expressive foam eyebrows,
 * floppy 4-finger foam hands, subtle spring-steel puppet arm rods, and spring-damper
 * soft-body foam squash-and-stretch physics.
 */
export class MuppetPuppet {
  constructor(scene, config) {
    this.scene = scene;
    this.id = config.id;
    this.name = config.name;
    this.primaryColor = config.primaryColor;
    this.secondaryColor = config.secondaryColor;
    this.noseColor = config.noseColor;
    this.accentColor = config.accentColor;
    this.browColor = config.browColor;
    this.hasEars = !!config.hasEars;
    this.hasBowtie = !!config.hasBowtie;
    this.hasBoa = !!config.hasBoa;

    // World kinematics (ground Y = 0)
    this.root = new THREE.Group();
    this.root.position.set(config.startX, 0, config.startZ);
    this.root.rotation.y = config.startRot || 0;
    this.scene.add(this.root);

    this.vel = new THREE.Vector3();
    this.targetPos = new THREE.Vector3(config.startX, 0, config.startZ);
    this.facingAngle = config.startRot || 0;
    this.walkPhase = Math.random() * Math.PI * 2;

    // Soft-body foam spring oscillators
    this.squash = { x: 1, y: 1, z: 1, vx: 0, vy: 0, vz: 0 };
    this.leftFistSquish = 0; // 0..0.72 foam flat-compression!
    this.rightFistSquish = 0;
    this.headWobble = { x: 0, z: 0, vx: 0, vz: 0 };
    this.mouthOpen = 0.2;
    this.mouthVel = 0;
    this.eyeJiggle = { x: 0, y: 0, vx: 0, vy: 0 };
    this.browAnger = 0.4; // -1 surprised, +1 furious
    this.armFlailIntensity = 0.25;
    this.knockdownAngle = 0;
    this.knockdownVel = 0;

    // Current limb pose targets & smoothed values
    this.pose = {
      lArmPitch: 0.2, lArmRoll: 0.35, lElbow: 0.4,
      rArmPitch: 0.2, rArmRoll: -0.35, rElbow: 0.4,
      torsoLeanX: 0, torsoLeanZ: 0, torsoTwist: 0,
      lLegPitch: 0, rLegPitch: 0,
    };

    // Track previous world positions of hands/feet to compute real velocity!
    this.prevRightHandWorld = new THREE.Vector3();
    this.prevLeftHandWorld = new THREE.Vector3();
    this.rightHandVel = new THREE.Vector3();
    this.leftHandVel = new THREE.Vector3();

    this.materials = {};
    this._buildPuppetMesh();

    // Initialize previous world positions
    this.root.updateMatrixWorld(true);
    this.rightHandPivot.getWorldPosition(this.prevRightHandWorld);
    this.leftHandPivot.getWorldPosition(this.prevLeftHandWorld);
  }

  _buildPuppetMesh() {
    const fleeceTex = createAntronFleeceTextures(this.primaryColor, this.secondaryColor);

    // Authentic Antron Fleece PBR Material with velvet backlit sheen!
    const fleeceMat = new THREE.MeshPhysicalMaterial({
      map: fleeceTex.map,
      bumpMap: fleeceTex.bumpMap,
      bumpScale: 0.22,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(this.primaryColor).lerp(new THREE.Color(0xffffff), 0.45),
    });
    this.materials.fleece = fleeceMat;

    const furTuftMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.primaryColor).lerp(new THREE.Color(this.secondaryColor), 0.25),
      roughness: 0.94,
      sheen: 0.9,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color(0xffffff),
    });
    this.materials.furTuft = furTuftMat;

    const feltMouthMat = new THREE.MeshStandardMaterial({ color: 0x5c0d16, roughness: 0.96 });
    const tongueMat = new THREE.MeshStandardMaterial({ color: 0xe85d75, roughness: 0.88 });
    const noseMat = new THREE.MeshPhysicalMaterial({
      color: this.noseColor,
      roughness: 0.86,
      sheen: 0.85,
      sheenColor: new THREE.Color(0xffffff),
    });
    const browMat = new THREE.MeshPhysicalMaterial({
      color: this.browColor,
      roughness: 0.92,
      sheen: 0.9,
      sheenColor: new THREE.Color(0xffffff),
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: this.accentColor,
      roughness: 0.82,
      sheen: 0.8,
      sheenColor: new THREE.Color(0xffffff),
    });
    // Glossy hollow styrene / ping-pong-ball eyes!
    const eyeWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xfafaf5,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 }); // Matte black felt pupils
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.35, metalness: 0.82 });

    // Whole-body soft squash pivot (grounded at Y=0)
    this.bodySquashGroup = new THREE.Group();
    this.root.add(this.bodySquashGroup);

    // ---- 1. LEGS & GIANT PLUSH FEET (0m -> 8.6m) ----
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 2.15, 8.6, 0);

      // Soft tubular foam thigh/shin
      const legMesh = new THREE.Mesh(new THREE.CapsuleGeometry(1.38, 4.4, 8, 16), fleeceMat);
      legMesh.position.y = -3.3;
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      hip.add(legMesh);

      // Giant flat plush Muppet foot (~4.5m long x 2.7m wide — size of a taxi!)
      const footGroup = new THREE.Group();
      footGroup.position.set(0, -7.2, 0.95);
      const footMain = new THREE.Mesh(new THREE.SphereGeometry(1.75, 16, 12), fleeceMat);
      footMain.scale.set(0.84, 0.72, 1.38);
      footMain.castShadow = true;
      footMain.receiveShadow = true;
      footGroup.add(footMain);

      // Three plush stitched toes on front of foot
      for (const tx of [-0.82, 0, 0.82]) {
        const toe = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), fleeceMat);
        toe.position.set(tx, -0.25, 2.05 - Math.abs(tx) * 0.25);
        toe.scale.set(0.9, 0.85, 1.15);
        toe.castShadow = true;
        footGroup.add(toe);
      }
      hip.add(footGroup);
      return { hip, footGroup };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    this.leftHip = leftLeg.hip;
    this.rightHip = rightLeg.hip;
    this.leftFoot = leftLeg.footGroup;
    this.rightFoot = rightLeg.footGroup;
    this.bodySquashGroup.add(this.leftHip, this.rightHip);

    // ---- 2. PEAR-SHAPED HOLLOW FOAM TORSO (8.2m -> 17.6m) ----
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 8.6, 0);
    this.bodySquashGroup.add(this.torsoPivot);

    // Lower belly bulge
    const belly = new THREE.Mesh(new THREE.SphereGeometry(4.0, 20, 16), fleeceMat);
    belly.position.set(0, 3.2, 0.3);
    belly.scale.set(1.06, 1.12, 0.96);
    belly.castShadow = true;
    belly.receiveShadow = true;
    this.torsoPivot.add(belly);

    // Upper chest taper
    const chest = new THREE.Mesh(new THREE.SphereGeometry(3.45, 20, 16), fleeceMat);
    chest.position.set(0, 6.6, 0.05);
    chest.scale.set(1.08, 1.06, 0.92);
    chest.castShadow = true;
    chest.receiveShadow = true;
    this.torsoPivot.add(chest);

    // Instanced shaggy fur/fleece tufts all over torso for unmistakably plush silhouette!
    this._addShaggyFurTufts(this.torsoPivot, furTuftMat, 220, { rx: 3.9, ry: 4.5, rz: 3.5, cy: 4.7 });

    // Costume accessories (authentic Muppet workshop charm!)
    if (this.hasBowtie) {
      const tieGroup = new THREE.Group();
      tieGroup.position.set(0, 8.1, 3.25);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 8), accentMat);
      tieGroup.add(knot);
      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.3, 6), accentMat);
        wing.rotation.z = s * Math.PI / 2;
        wing.scale.set(0.8, 1, 0.45);
        wing.position.x = s * 1.15;
        wing.castShadow = true;
        tieGroup.add(wing);
      }
      this.torsoPivot.add(tieGroup);
    }

    if (this.hasBoa) {
      // Fluffy hot-pink feather boa around the neck!
      const boaGroup = new THREE.Group();
      boaGroup.position.set(0, 8.6, 0.2);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 + (i % 3) * 0.16, 1), accentMat);
        puff.position.set(Math.cos(a) * 3.15, Math.sin(i * 2.1) * 0.28, Math.sin(a) * 2.85);
        puff.castShadow = true;
        boaGroup.add(puff);
      }
      this.torsoPivot.add(boaGroup);
    }

    // ---- 3. FLOPPY POLY-FIL ARMS, 4-FINGER FOAM HANDS & ARM RODS ----
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 3.65, 7.6, 0.1);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(1.02, 3.6, 8, 14), fleeceMat);
      upperArm.position.set(side * 0.25, -2.1, 0);
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(side * 0.35, -4.35, 0);
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.92, 3.3, 8, 14), fleeceMat);
      forearm.position.set(0, -1.9, 0);
      forearm.castShadow = true;
      elbow.add(forearm);

      // Soft foam 4-finger Muppet hand (squishes flat on impact!)
      const handPivot = new THREE.Group();
      handPivot.position.set(0, -4.1, 0);
      elbow.add(handPivot);

      const palm = new THREE.Mesh(new THREE.SphereGeometry(1.38, 14, 12), fleeceMat);
      palm.scale.set(1.0, 1.05, 0.72);
      palm.castShadow = true;
      handPivot.add(palm);

      // 3 floppy foam fingers + thumb
      for (let f = -1; f <= 1; f++) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.35, 6, 10), fleeceMat);
        finger.position.set(f * 0.72, -1.45, 0.08);
        finger.rotation.z = f * 0.16;
        finger.castShadow = true;
        handPivot.add(finger);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.05, 6, 10), fleeceMat);
      thumb.position.set(-side * 1.18, -0.45, 0.35);
      thumb.rotation.z = side * 0.78;
      thumb.castShadow = true;
      handPivot.add(thumb);

      // Subtle authentic matte spring-steel puppeteer arm rod extending from wrist!
      const armRod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 11.5, 6), rodMat);
      armRod.position.set(side * 0.25, -5.6, -0.6);
      armRod.rotation.x = -0.18;
      armRod.rotation.z = side * 0.08;
      handPivot.add(armRod);

      return { shoulder, elbow, handPivot };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.leftShoulder = leftArm.shoulder;
    this.leftElbow = leftArm.elbow;
    this.leftHandPivot = leftArm.handPivot;
    this.rightShoulder = rightArm.shoulder;
    this.rightElbow = rightArm.elbow;
    this.rightHandPivot = rightArm.handPivot;
    this.torsoPivot.add(this.leftShoulder, this.rightShoulder);

    // ---- 4. ICONIC SPLIT-JAW MUPPET HEAD (17.5m -> 24.38m = 80 FT EXACT!) ----
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 9.2, 0.25); // 8.6 + 9.2 = 17.8m neck hinge
    this.torsoPivot.add(this.headPivot);

    // Lower jaw (hinged at back of throat, holds felt mouth floor + pink tongue)
    this.lowerJaw = new THREE.Group();
    this.lowerJaw.position.set(0, 0.6, -0.35);
    this.headPivot.add(this.lowerJaw);

    const jawOuter = new THREE.Mesh(new THREE.SphereGeometry(2.65, 18, 12, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52), fleeceMat);
    jawOuter.position.set(0, 0.35, 1.55);
    jawOuter.scale.set(1.06, 0.72, 1.25);
    jawOuter.castShadow = true;
    this.lowerJaw.add(jawOuter);

    // Dark red felt inner mouthplate floor
    const lowerMouthPlate = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.35, 0.22, 18), feltMouthMat);
    lowerMouthPlate.position.set(0, 0.28, 1.6);
    lowerMouthPlate.scale.set(1.04, 1, 1.2);
    this.lowerJaw.add(lowerMouthPlate);

    // Soft pink foam tongue!
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(1.32, 14, 10), tongueMat);
    tongue.position.set(0, 0.45, 1.95);
    tongue.scale.set(1.05, 0.28, 1.38);
    this.lowerJaw.add(tongue);

    // Upper cranium (hinges upward when mouth opens — classic hand-puppet articulation!)
    this.upperHead = new THREE.Group();
    this.upperHead.position.set(0, 1.05, -0.35);
    this.headPivot.add(this.upperHead);

    // Upper roof of mouth (dark red felt)
    const upperMouthPlate = new THREE.Mesh(new THREE.CylinderGeometry(2.48, 2.48, 0.22, 18), feltMouthMat);
    upperMouthPlate.position.set(0, 0.08, 1.65);
    upperMouthPlate.scale.set(1.04, 1, 1.22);
    this.upperHead.add(upperMouthPlate);

    // Main fuzzy head dome (top reaches ~24.38m!)
    const skull = new THREE.Mesh(new THREE.SphereGeometry(2.85, 20, 16), fleeceMat);
    skull.position.set(0, 2.2, 0.8);
    skull.scale.set(1.02, 1.12, 1.18);
    skull.castShadow = true;
    skull.receiveShadow = true;
    this.upperHead.add(skull);

    // Upper snout / lip ridge
    const snout = new THREE.Mesh(new THREE.SphereGeometry(2.25, 16, 12), fleeceMat);
    snout.position.set(0, 1.0, 2.55);
    snout.scale.set(1.22, 0.56, 0.92);
    snout.castShadow = true;
    this.upperHead.add(snout);

    // Shaggy mop-top crown fur tufts reaching exact 80 ft (24.38m) peak!
    this._addShaggyFurTufts(this.upperHead, furTuftMat, 85, { rx: 2.8, ry: 1.9, rz: 2.7, cy: 3.85 });

    // Big bulbous felt/foam Muppet nose!
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.18, 16, 14), noseMat);
    nose.position.set(0, 1.85, 3.85);
    nose.scale.set(0.95, 1.12, 1.15);
    nose.castShadow = true;
    this.upperHead.add(nose);

    // Oversized glossy hollow ping-pong-ball eyes + matte black felt pupils!
    this.leftEyeGroup = new THREE.Group();
    this.rightEyeGroup = new THREE.Group();
    this.leftEyeGroup.position.set(-1.12, 3.35, 3.1);
    this.rightEyeGroup.position.set(1.12, 3.35, 3.1);

    const buildEye = (group, pupilOffsetX) => {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1.08, 18, 16), eyeWhiteMat);
      ball.castShadow = true;
      group.add(ball);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), pupilMat);
      pupil.scale.set(1, 1, 0.35);
      pupil.position.set(pupilOffsetX, 0.05, 0.96);
      group.add(pupil);
      return pupil;
    };

    // Slightly cross-eyed Henson focus!
    this.leftPupil = buildEye(this.leftEyeGroup, 0.22);
    this.rightPupil = buildEye(this.rightEyeGroup, -0.22);
    this.upperHead.add(this.leftEyeGroup, this.rightEyeGroup);

    // Heavy expressive shaggy eyebrows
    this.leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.9, 6, 10), browMat);
    this.leftBrow.rotation.z = Math.PI / 2 - 0.25;
    this.leftBrow.position.set(-1.18, 4.48, 3.35);
    this.leftBrow.castShadow = true;

    this.rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.9, 6, 10), browMat);
    this.rightBrow.rotation.z = Math.PI / 2 + 0.25;
    this.rightBrow.position.set(1.18, 4.48, 3.35);
    this.rightBrow.castShadow = true;
    this.upperHead.add(this.leftBrow, this.rightBrow);

    // Floppy furry monster ears or little curved plush horn tufts
    if (this.hasEars) {
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.65, 2.2, 6, 10), fleeceMat);
        ear.position.set(s * 3.1, 2.5, 0.6);
        ear.rotation.z = s * 0.95;
        ear.castShadow = true;
        this.upperHead.add(ear);
      }
    } else {
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.68, 2.1, 8), browMat);
        horn.position.set(s * 1.95, 5.15, 0.9);
        horn.rotation.z = -s * 0.42;
        horn.castShadow = true;
        this.upperHead.add(horn);
      }
    }
  }

  _addShaggyFurTufts(parent, mat, count, bounds) {
    // Instanced shaggy cone/diamond fur clumps break up the silhouette so the 80ft puppet looks genuinely fuzzy!
    const geo = new THREE.ConeGeometry(0.58, 1.45, 5);
    geo.translate(0, 0.45, 0);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      // Fibonacci sphere distribution
      const phi = Math.acos(1 - 2 * ((i + 0.5) / count));
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);

      dummy.position.set(nx * bounds.rx, bounds.cy + ny * bounds.ry, nz * bounds.rz);
      dir.set(nx, ny - 0.35, nz).normalize(); // Fur droops slightly under gravity!
      dummy.quaternion.setFromUnitVectors(up, dir);
      const s = 0.72 + ((i * 37) % 10) * 0.065;
      dummy.scale.set(s, s * 1.15, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    parent.add(mesh);
  }

  /**
   * Apply wet/dry visual look when material profile changes
   */
  applyMaterialProfile(profileKey) {
    const p = MATERIAL_PROFILES[profileKey] || MATERIAL_PROFILES.authentic;
    if (profileKey === 'waterlogged') {
      // Wet Antron fleece looks darker, sleeker, heavier
      this.materials.fleece.color.setHex(0x8fa0b0);
      this.materials.fleece.roughness = 0.58;
      this.materials.fleece.sheen = 0.35;
      this.materials.furTuft.color.set(this.primaryColor).multiplyScalar(0.58);
    } else if (profileKey === 'denseKaiju') {
      this.materials.fleece.color.setHex(0xffffff);
      this.materials.fleece.roughness = 0.42;
      this.materials.fleece.sheen = 0.1;
      this.materials.furTuft.color.set(this.primaryColor);
    } else {
      // Authentic dry fuzzy Antron fleece!
      this.materials.fleece.color.setHex(0xffffff);
      this.materials.fleece.roughness = 0.92;
      this.materials.fleece.sheen = 1.0;
      this.materials.furTuft.color.set(this.primaryColor).lerp(new THREE.Color(this.secondaryColor), 0.25);
    }
  }

  /**
   * Trigger soft-body squash-and-stretch impulse on the puppet!
   */
  triggerSquash(amount = 0.32, isFist = null) {
    if (isFist === 'right') {
      this.rightFistSquish = Math.min(0.74, amount);
    } else if (isFist === 'left') {
      this.leftFistSquish = Math.min(0.74, amount);
    } else {
      this.squash.vy -= amount * 6.5;
      this.squash.vx += amount * 4.5;
      this.squash.vz += amount * 4.5;
    }
    // Always make the head wobble, eyes jiggle, and mouth pop open in classic Muppet reaction!
    this.headWobble.vx += (Math.random() - 0.5) * 8.5 * amount;
    this.headWobble.vz += (Math.random() - 0.5) * 9.5 * amount;
    this.eyeJiggle.vx += (Math.random() - 0.5) * 6.0;
    this.eyeJiggle.vy += (Math.random() - 0.5) * 6.0;
    this.mouthVel += 4.5 + amount * 6.0;
  }

  getRightHandWorldPos(out = new THREE.Vector3()) {
    return this.rightHandPivot.getWorldPosition(out);
  }

  getLeftHandWorldPos(out = new THREE.Vector3()) {
    return this.leftHandPivot.getWorldPosition(out);
  }

  getFootWorldPos(side = 'right', out = new THREE.Vector3()) {
    return (side === 'right' ? this.rightFoot : this.leftFoot).getWorldPosition(out);
  }

  getTorsoWorldPos(out = new THREE.Vector3()) {
    return this.torsoPivot.getWorldPosition(out);
  }

  update(dt, time, profileKey) {
    const p = MATERIAL_PROFILES[profileKey] || MATERIAL_PROFILES.authentic;
    const soft = p.softSquishFactor;

    // 1. Move smoothly toward target position
    const toTarget = new THREE.Vector3().subVectors(this.targetPos, this.root.position);
    toTarget.y = 0;
    const dist = toTarget.length();
    const moveSpeed = profileKey === 'waterlogged' ? 4.4 : 6.2;

    if (dist > 0.35) {
      toTarget.normalize();
      this.vel.lerp(toTarget.multiplyScalar(moveSpeed), Math.min(1, dt * 4.5));
      this.walkPhase += dt * (profileKey === 'waterlogged' ? 4.2 : 6.0);
    } else {
      this.vel.multiplyScalar(Math.exp(-5.0 * dt));
    }
    this.root.position.addScaledVector(this.vel, dt);

    // Clamp inside the intersection canyon so puppets stay in view & collide with corner facades cleanly
    this.root.position.x = THREE.MathUtils.clamp(this.root.position.x, -17.5, 17.5);
    this.root.position.z = THREE.MathUtils.clamp(this.root.position.z, -17.5, 17.5);

    // Smooth yaw facing
    let diff = this.facingAngle - this.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.root.rotation.y += diff * Math.min(1, dt * 5.2);

    // 2. Soft-body foam spring-damper physics (squash & stretch + head wobble + eye jiggle)
    const kSquash = profileKey === 'denseKaiju' ? 90 : 34;
    const cSquash = profileKey === 'denseKaiju' ? 14 : 4.2;

    const restY = profileKey === 'waterlogged' ? 0.91 : 1.0; // Wet foam sags slightly!
    const restXZ = profileKey === 'waterlogged' ? 1.05 : 1.0;

    this.squash.vy += (-kSquash * (this.squash.y - restY) - cSquash * this.squash.vy) * dt;
    this.squash.vx += (-kSquash * (this.squash.x - restXZ) - cSquash * this.squash.vx) * dt;
    this.squash.vz += (-kSquash * (this.squash.z - restXZ) - cSquash * this.squash.vz) * dt;

    this.squash.y = THREE.MathUtils.clamp(this.squash.y + this.squash.vy * dt, 0.58, 1.35);
    this.squash.x = THREE.MathUtils.clamp(this.squash.x + this.squash.vx * dt, 0.72, 1.42);
    this.squash.z = THREE.MathUtils.clamp(this.squash.z + this.squash.vz * dt, 0.72, 1.42);

    this.bodySquashGroup.scale.set(this.squash.x, this.squash.y, this.squash.z);

    // Fist foam compression springs back with plush rebound!
    this.rightFistSquish *= Math.exp(-5.5 * dt);
    this.leftFistSquish *= Math.exp(-5.5 * dt);
    const rs = this.rightFistSquish * soft;
    const ls = this.leftFistSquish * soft;
    this.rightHandPivot.scale.set(1 + rs * 0.65, 1 - rs * 0.78, 1 + rs * 0.65);
    this.leftHandPivot.scale.set(1 + ls * 0.65, 1 - ls * 0.78, 1 + ls * 0.65);

    // Knockdown bounce spring
    this.knockdownVel += (-18 * this.knockdownAngle - 3.6 * this.knockdownVel) * dt;
    this.knockdownAngle = THREE.MathUtils.clamp(this.knockdownAngle + this.knockdownVel * dt, -0.75, 0.75);
    this.bodySquashGroup.rotation.x = this.knockdownAngle;

    // Head wobble (giant hollow foam head bobs dramatically!)
    const kHead = 24;
    const cHead = 3.6;
    this.headWobble.vx += (-kHead * this.headWobble.x - cHead * this.headWobble.vx) * dt;
    this.headWobble.vz += (-kHead * this.headWobble.z - cHead * this.headWobble.vz) * dt;
    this.headWobble.x = THREE.MathUtils.clamp(this.headWobble.x + this.headWobble.vx * dt, -0.45, 0.45);
    this.headWobble.z = THREE.MathUtils.clamp(this.headWobble.z + this.headWobble.vz * dt, -0.45, 0.45);

    // Flapping Muppet mouth spring!
    this.mouthVel += (-38 * (this.mouthOpen - 0.14) - 5.2 * this.mouthVel) * dt;
    this.mouthOpen = THREE.MathUtils.clamp(this.mouthOpen + this.mouthVel * dt, 0.04, 1.05);
    this.upperHead.rotation.x = -this.mouthOpen * 0.42 + this.headWobble.x;
    this.lowerJaw.rotation.x = this.mouthOpen * 0.56;
    this.headPivot.rotation.z = this.headWobble.z;

    // Googly eye pupil jiggle
    this.eyeJiggle.vx += (-52 * this.eyeJiggle.x - 4.8 * this.eyeJiggle.vx) * dt;
    this.eyeJiggle.vy += (-52 * this.eyeJiggle.y - 4.8 * this.eyeJiggle.vy) * dt;
    this.eyeJiggle.x = THREE.MathUtils.clamp(this.eyeJiggle.x + this.eyeJiggle.vx * dt, -0.25, 0.25);
    this.eyeJiggle.y = THREE.MathUtils.clamp(this.eyeJiggle.y + this.eyeJiggle.vy * dt, -0.25, 0.25);
    this.leftPupil.position.x = 0.22 + this.eyeJiggle.x;
    this.leftPupil.position.y = 0.05 + this.eyeJiggle.y;
    this.rightPupil.position.x = -0.22 - this.eyeJiggle.x * 0.85;
    this.rightPupil.position.y = 0.05 - this.eyeJiggle.y * 0.85;

    // Expressive eyebrows
    this.leftBrow.rotation.z = Math.PI / 2 - 0.34 * this.browAnger;
    this.rightBrow.rotation.z = Math.PI / 2 + 0.34 * this.browAnger;
    this.leftBrow.position.y = 4.52 - this.browAnger * 0.22;
    this.rightBrow.position.y = 4.52 - this.browAnger * 0.22;

    // 3. Apply walk gait + expressive puppet flail!
    const speedRatio = Math.min(1, this.vel.length() / 5.5);
    const gaitSwing = Math.sin(this.walkPhase) * 0.52 * speedRatio;
    const gaitBounce = Math.abs(Math.sin(this.walkPhase)) * 0.55 * speedRatio;

    this.root.position.y = gaitBounce;
    this.leftHip.rotation.x = gaitSwing + this.pose.lLegPitch;
    this.rightHip.rotation.x = -gaitSwing + this.pose.rLegPitch;

    this.torsoPivot.rotation.x = this.pose.torsoLeanX + Math.sin(this.walkPhase * 2) * 0.04 * speedRatio;
    this.torsoPivot.rotation.z = this.pose.torsoLeanZ + Math.cos(this.walkPhase) * 0.08 * speedRatio;
    this.torsoPivot.rotation.y = this.pose.torsoTwist;

    // Classic Kermit/Monster flail overlay
    const flail = Math.sin(time * 13 + (this.id === 'barnaby' ? 0 : 1.7)) * this.armFlailIntensity;
    this.leftShoulder.rotation.x = this.pose.lArmPitch - gaitSwing * 0.45 + flail * 0.35;
    this.leftShoulder.rotation.z = this.pose.lArmRoll + Math.abs(flail) * 0.45;
    this.leftElbow.rotation.x = -Math.abs(this.pose.lElbow + flail * 0.5);

    this.rightShoulder.rotation.x = this.pose.rArmPitch + gaitSwing * 0.45 - flail * 0.35;
    this.rightShoulder.rotation.z = this.pose.rArmRoll - Math.abs(flail) * 0.45;
    this.rightElbow.rotation.x = -Math.abs(this.pose.rElbow - flail * 0.5);

    // 4. Compute real world hand velocities for impact physics & wind gust wakes
    this.root.updateMatrixWorld(true);
    const curR = this.rightHandPivot.getWorldPosition(new THREE.Vector3());
    const curL = this.leftHandPivot.getWorldPosition(new THREE.Vector3());
    if (dt > 0.0001) {
      this.rightHandVel.subVectors(curR, this.prevRightHandWorld).divideScalar(dt);
      this.leftHandVel.subVectors(curL, this.prevLeftHandWorld).divideScalar(dt);
    }
    this.prevRightHandWorld.copy(curR);
    this.prevLeftHandWorld.copy(curL);
  }
}

/**
 * Orchestrates the two 80-foot Muppets fighting and rampaging through the city center,
 * routing every physical collision through the real contact-mechanics solver.
 */
export class MuppetBattleDirector {
  constructor(scene, city, onImpactCallback) {
    this.scene = scene;
    this.city = city;
    this.onImpact = onImpactCallback;
    this.profileKey = 'authentic';

    // Two distinct 80-foot original Muppet-style monsters!
    this.barnaby = new MuppetPuppet(scene, {
      id: 'barnaby',
      name: 'Barnaby (80ft Orange Monster)',
      primaryColor: '#eb6521',
      secondaryColor: '#bf3e0f',
      noseColor: '#7a2c8a',
      accentColor: '#19a89d',
      browColor: '#4c1d6b',
      startX: -8.5,
      startZ: -3.0,
      startRot: Math.PI * 0.45,
      hasBowtie: true,
      hasEars: false,
    });

    this.growlda = new MuppetPuppet(scene, {
      id: 'growlda',
      name: 'Growlda (80ft Teal Beast)',
      primaryColor: '#1ca687',
      secondaryColor: '#0e6e5c',
      noseColor: '#f2c12e',
      accentColor: '#eb3b8b',
      browColor: '#d4267a',
      startX: 8.5,
      startZ: 3.0,
      startRot: -Math.PI * 0.55,
      hasBoa: true,
      hasEars: true,
    });

    this.puppets = [this.barnaby, this.growlda];

    // Rampage choreography state machine
    this.actionQueue = [];
    this.currentAction = null;
    this.actionTimer = 0;
    this.actionHitDone = false;
    this.cycleIndex = 0;

    // Start immediately with a dramatic building haymaker + brawl sequence so the user sees physics right away!
    this.startAction('ROAR_INTRO');
  }

  setMaterialProfile(profileKey) {
    this.profileKey = profileKey;
    for (const p of this.puppets) {
      p.applyMaterialProfile(profileKey);
    }
  }

  queueManualAction(actionType) {
    this.startAction(actionType);
  }

  startAction(type) {
    this.currentAction = { type };
    this.actionTimer = 0;
    this.actionHitDone = false;

    // Reset default poses
    for (const p of this.puppets) {
      p.armFlailIntensity = 0.22;
      p.browAnger = 0.55;
      p.pose.lLegPitch = 0;
      p.pose.rLegPitch = 0;
      p.pose.torsoLeanX = 0;
      p.pose.torsoLeanZ = 0;
      p.pose.torsoTwist = 0;
    }

    if (type === 'ROAR_INTRO') {
      this.barnaby.targetPos.set(-7.5, 0, -2.5);
      this.growlda.targetPos.set(7.5, 0, 2.5);
      this.currentAction.duration = 2.8;
    } else if (type === 'BUILDING_HAYMAKER') {
      // Barnaby charges Metro Glass Tower (NW) and punches the 6th-floor glass curtain wall!
      this.barnaby.targetPos.set(-15.2, 0, -14.8);
      this.growlda.targetPos.set(7.5, 0, 5.0);
      this.currentAction.duration = 4.6;
      this.currentAction.attacker = this.barnaby;
      this.currentAction.targetCorner = new THREE.Vector3(-22.4, 15.5, -22.4);
      this.currentAction.targetType = 'curtainGlass';
    } else if (type === 'BRAWL_CLASH') {
      // Both storm the center of the intersection and trade massive squishy haymakers!
      this.barnaby.targetPos.set(-4.2, 0, 0.5);
      this.growlda.targetPos.set(4.2, 0, -0.5);
      this.currentAction.duration = 4.5;
    } else if (type === 'TAXI_STOMP') {
      // Growlda stomps squarely onto the yellow taxi in the middle of the intersection!
      this.growlda.targetPos.set(-3.8, 0, 6.8);
      this.barnaby.targetPos.set(9.2, 0, -5.0);
      this.currentAction.duration = 4.4;
      this.currentAction.attacker = this.growlda;
    } else if (type === 'BODY_SLAM') {
      // Barnaby body-checks Growlda toward the SE cafe plaza & traffic signal pole!
      this.barnaby.targetPos.set(4.0, 0, 6.0);
      this.growlda.targetPos.set(12.2, 0, 12.2);
      this.currentAction.duration = 4.8;
    } else if (type === 'MASONRY_SMASH') {
      // Growlda slams into Henson Mercantile Brick Building (NE)!
      this.growlda.targetPos.set(15.2, 0, -14.8);
      this.barnaby.targetPos.set(-6.5, 0, 6.5);
      this.currentAction.duration = 4.5;
      this.currentAction.attacker = this.growlda;
      this.currentAction.targetCorner = new THREE.Vector3(22.4, 14.5, -22.4);
      this.currentAction.targetType = 'concreteFacade';
    }
  }

  _pickNextAction() {
    const sequence = [
      'BUILDING_HAYMAKER',
      'TAXI_STOMP',
      'BRAWL_CLASH',
      'BODY_SLAM',
      'MASONRY_SMASH',
      'BRAWL_CLASH',
      'TAXI_STOMP',
    ];
    const next = sequence[this.cycleIndex % sequence.length];
    this.cycleIndex++;
    this.startAction(next);
  }

  _emitImpact(puppet, worldPos, targetType, bodyPart, impactSpeedMS, impactDir, extraLabel = null) {
    const result = solveImpact({
      profileKey: this.profileKey,
      bodyPart,
      targetType,
      impactSpeedMS,
      contactAreaM2: bodyPart === 'torso' ? 24 : (bodyPart === 'foot' ? 11.5 : 8.5),
    });

    const colorHex = new THREE.Color(puppet.primaryColor).getHex();
    this.city.applyPhysicsImpact(worldPos, result, colorHex, impactDir);

    if (this.onImpact) {
      this.onImpact({
        puppet,
        worldPos: worldPos.clone(),
        result,
        extraLabel,
      });
    }
    return result;
  }

  update(dt, time) {
    this.actionTimer += dt;
    const t = this.actionTimer;
    const act = this.currentAction;

    // Face each other by default
    const bToG = Math.atan2(
      this.growlda.root.position.x - this.barnaby.root.position.x,
      this.growlda.root.position.z - this.barnaby.root.position.z
    );
    const gToB = bToG + Math.PI;
    this.barnaby.facingAngle = bToG;
    this.growlda.facingAngle = gToB;

    if (act.type === 'ROAR_INTRO') {
      // Dramatic entrance: flapping mouths, wild puppet arm flailing!
      for (const p of this.puppets) {
        p.pose.lArmPitch = -2.45;
        p.pose.rArmPitch = -2.45;
        p.pose.lArmRoll = 0.75;
        p.pose.rArmRoll = -0.75;
        p.armFlailIntensity = 0.85;
        p.mouthOpen = 0.65 + Math.sin(time * 16) * 0.28;
      }
      if (!this.actionHitDone && t > 1.2) {
        this.actionHitDone = true;
        // Loud roar gust ripples nearby trees & papers
        this.city.spawnBlownPapers(new THREE.Vector3(0, 1, 0), 8);
      }
    } else if (act.type === 'BUILDING_HAYMAKER' || act.type === 'MASONRY_SMASH') {
      const attacker = act.attacker;
      const other = attacker === this.barnaby ? this.growlda : this.barnaby;
      const corner = act.targetCorner;

      attacker.facingAngle = Math.atan2(
        corner.x - attacker.root.position.x,
        corner.z - attacker.root.position.z
      );

      if (t < 2.0) {
        // Wind-up massive haymaker!
        attacker.pose.rArmPitch = -1.6;
        attacker.pose.rArmRoll = -1.35;
        attacker.pose.torsoTwist = -0.75;
        attacker.pose.lArmPitch = -0.7;
        attacker.mouthOpen = 0.72 + Math.sin(time * 14) * 0.15;
        other.armFlailIntensity = 0.55;
      } else if (t < 2.55) {
        // Swing straight into the skyscraper facade!
        attacker.pose.rArmPitch = -1.55;
        attacker.pose.rArmRoll = 0.35;
        attacker.pose.torsoTwist = 0.65;
        attacker.pose.torsoLeanX = 0.22;

        if (!this.actionHitDone && t > 2.28) {
          this.actionHitDone = true;
          const fistPos = attacker.getRightHandWorldPos();
          // Snap visual contact point onto building face
          const dir = new THREE.Vector3().subVectors(corner, attacker.root.position).normalize();
          const res = this._emitImpact(attacker, corner, act.targetType, 'fist', 15.8, dir);
          attacker.triggerSquash(res.foamSquishStrain, 'right');
          attacker.browAnger = res.structuralBroken ? 0.9 : -0.85; // Surprised brow when fist squishes harmlessly!
        }
      } else {
        // Confused rebound wobble after squishy punch!
        attacker.pose.rArmPitch = -0.4;
        attacker.pose.rArmRoll = -0.6;
        attacker.pose.torsoTwist = -0.15;
        attacker.pose.torsoLeanX = -0.12;
        attacker.armFlailIntensity = 0.3;
      }
    } else if (act.type === 'TAXI_STOMP') {
      const attacker = act.attacker;
      const other = attacker === this.barnaby ? this.growlda : this.barnaby;
      other.armFlailIntensity = 0.5;
      other.pose.lArmPitch = -1.9;
      other.pose.rArmPitch = -1.9;

      if (t < 1.9) {
        // Lift giant 4.5m plush foot dramatically over the yellow taxi!
        attacker.pose.rLegPitch = -1.05;
        attacker.pose.lArmPitch = -1.4;
        attacker.pose.rArmPitch = -1.4;
        attacker.pose.torsoLeanX = -0.18;
        attacker.mouthOpen = 0.78;
      } else if (t < 2.5) {
        // STOMP down!
        attacker.pose.rLegPitch = 0.22;
        attacker.pose.torsoLeanX = 0.24;
        if (!this.actionHitDone && t > 2.15) {
          this.actionHitDone = true;
          const stompPos = new THREE.Vector3(-4.2, 1.2, 7.5); // Center intersection yellow taxi!
          const res = this._emitImpact(attacker, stompPos, 'carRoof', 'foot', 11.4, new THREE.Vector3(0, -1, 0));
          attacker.triggerSquash(res.foamSquishStrain * 0.75);
          attacker.browAnger = res.structuralBroken ? 0.9 : -0.7;
        }
      } else {
        attacker.pose.rLegPitch = 0;
        attacker.pose.torsoLeanX = 0;
      }
    } else if (act.type === 'BRAWL_CLASH') {
      // Classic giant Muppet slap-fight & haymaker bounce in the middle of the intersection!
      if (t < 1.7) {
        this.barnaby.pose.rArmPitch = -1.7;
        this.barnaby.pose.torsoTwist = -0.7;
        this.growlda.pose.lArmPitch = -1.7;
        this.growlda.pose.torsoTwist = 0.7;
        this.barnaby.mouthOpen = 0.75;
        this.growlda.mouthOpen = 0.75;
      } else if (t < 2.3) {
        this.barnaby.pose.rArmPitch = -1.35;
        this.barnaby.pose.torsoTwist = 0.7;
        this.growlda.pose.lArmPitch = -1.35;
        this.growlda.pose.torsoTwist = -0.7;

        if (!this.actionHitDone && t > 1.92) {
          this.actionHitDone = true;
          const midPos = new THREE.Vector3()
            .addVectors(this.barnaby.root.position, this.growlda.root.position)
            .multiplyScalar(0.5);
          midPos.y = 14.5;

          const dir = new THREE.Vector3().subVectors(this.growlda.root.position, this.barnaby.root.position).normalize();
          const res = this._emitImpact(this.barnaby, midPos, 'muppet', 'fist', 14.2, dir);
          this.barnaby.triggerSquash(0.55, 'right');
          this.growlda.triggerSquash(0.52);
          this.growlda.knockdownVel += 2.6;
          this.city.spawnLintBurst(midPos, new THREE.Color(this.growlda.primaryColor).getHex(), 20);
        }
      } else if (t < 3.6) {
        // Growlda wild flail counter-slap!
        this.growlda.pose.rArmPitch = -2.1 + Math.sin(time * 18) * 0.6;
        this.growlda.armFlailIntensity = 0.9;
        this.barnaby.pose.lArmPitch = -1.6;
        this.barnaby.armFlailIntensity = 0.75;
      }
    } else if (act.type === 'BODY_SLAM') {
      // Barnaby shoves Growlda into the SE plaza corner — clips traffic pole & sends cafe umbrellas flying!
      if (t < 1.8) {
        this.barnaby.pose.lArmPitch = -1.4;
        this.barnaby.pose.rArmPitch = -1.4;
        this.barnaby.pose.torsoLeanX = 0.25;
        this.growlda.armFlailIntensity = 0.85;
        this.growlda.mouthOpen = 0.88;
      } else if (t < 2.6) {
        if (!this.actionHitDone && t > 2.0) {
          this.actionHitDone = true;
          const poleCorner = new THREE.Vector3(16.8, 4.5, 16.8);
          const dir = new THREE.Vector3(0.7, 0, 0.7);
          // 1) Arm rod / torso clips the SE traffic signal pole!
          this._emitImpact(this.growlda, poleCorner, 'lamppost', 'armRod', 10.2, dir);
          // 2) Flailing plush foot/arm sends SE plaza cafe umbrellas & trash cans tumbling!
          const plazaPos = new THREE.Vector3(19.5, 1.5, 19.5);
          this._emitImpact(this.growlda, plazaPos, 'streetProp', 'torso', 9.5, dir);
          this.growlda.triggerSquash(0.58);
          this.growlda.knockdownVel += 3.2;
          this.barnaby.triggerSquash(0.32);
        }
      } else {
        this.growlda.armFlailIntensity = 0.45;
      }
    }

    // Update both puppets and broadcast real aerodynamic wind gusts to city trees/clutter!
    for (const p of this.puppets) {
      p.update(dt, time, this.profileKey);
      const speedR = p.rightHandVel.length();
      const speedL = p.leftHandVel.length();
      const maxLimbSpeed = Math.max(speedR, speedL);
      if (maxLimbSpeed > 4.5) {
        const limbPos = speedR > speedL ? p.getRightHandWorldPos() : p.getLeftHandWorldPos();
        const windDir = (speedR > speedL ? p.rightHandVel : p.leftHandVel).clone().normalize();
        const gust = computeAirGustMS(maxLimbSpeed, 6.0, this.profileKey);
        this.city.applyWindGust(limbPos, windDir, gust, dt);
      }
    }

    if (t >= act.duration) {
      this._pickNextAction();
    }
  }
}
