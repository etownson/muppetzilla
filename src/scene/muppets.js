import * as THREE from 'three';
import { createAntronFleeceTextures } from './textures.js';
import { solveImpact, computeAirGustMS, MATERIAL_PROFILES, GRAVITY } from '../physics/muppetPhysics.js';

/**
 * Builds a hyper-tactile 80-foot (24.38 m) tall Henson/Muppet-style monster puppet
 * with Antron fleece sheen, instanced shaggy fur tufts, split hinged foam mouth + tongue,
 * glossy hollow ping-pong-ball eyes with jiggling pupils, expressive foam eyebrows,
 * floppy 4-finger foam hands, subtle spring-steel puppet arm rods, AND full 3D ballistic
 * airborne flight, tumbling, skyscraper wall rebounds, and plush ground bounces!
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

    // World footprint root (X, 0, Z) + facing yaw
    this.root = new THREE.Group();
    this.root.position.set(config.startX, 0, config.startZ);
    this.root.rotation.y = config.startRot || 0;
    this.scene.add(this.root);

    // 3D Ballistic Center-of-Mass Physics State!
    this.comY = 11.5; // Center of mass height (~half of 24.38m body)
    this.vel = new THREE.Vector3(); // Full 3D linear velocity (m/s)
    this.targetPos = new THREE.Vector3(config.startX, 0, config.startZ);
    this.facingAngle = config.startRot || 0;
    this.walkPhase = Math.random() * Math.PI * 2;

    // Ballistic / Ragdoll-Tumble / Grappled state
    this.physicsMode = 'grounded'; // 'grounded' | 'airborne' | 'tumbled' | 'grappled'
    this.tumbleX = 0; // Pitch around COM (rad)
    this.tumbleZ = 0; // Roll around COM (rad)
    this.tumbleVelX = 0;
    this.tumbleVelZ = 0;
    this.spinVelY = 0;
    this.recoveryTimer = 0;
    this.wallHitCooldown = 0;
    this.groundBounceCount = 0;
    this.lintTrailTimer = 0;

    // Soft-body foam spring oscillators
    this.squash = { x: 1, y: 1, z: 1, vx: 0, vy: 0, vz: 0 };
    this.leftFistSquish = 0;
    this.rightFistSquish = 0;
    this.headWobble = { x: 0, z: 0, vx: 0, vz: 0 };
    this.mouthOpen = 0.25;
    this.mouthVel = 0;
    this.eyeJiggle = { x: 0, y: 0, vx: 0, vy: 0 };
    this.browAnger = 0.65;
    this.armFlailIntensity = 0.4;

    // Current limb pose targets & smoothed values
    this.pose = {
      lArmPitch: 0.2, lArmRoll: 0.35, lElbow: 0.4,
      rArmPitch: 0.2, rArmRoll: -0.35, rElbow: 0.4,
      torsoLeanX: 0, torsoLeanZ: 0, torsoTwist: 0,
      lLegPitch: 0, rLegPitch: 0,
    };

    // Track previous world positions of hands to compute real velocity!
    this.prevRightHandWorld = new THREE.Vector3();
    this.prevLeftHandWorld = new THREE.Vector3();
    this.rightHandVel = new THREE.Vector3();
    this.leftHandVel = new THREE.Vector3();

    this.materials = {};
    this._buildPuppetMesh();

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
    const eyeWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xfafaf5,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 });
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.35, metalness: 0.82 });

    // Center-of-mass pivot enables true 3D end-over-end airborne tumbling & horizontal slams!
    this.tumblePivot = new THREE.Group();
    this.tumblePivot.position.set(0, 11.5, 0);
    this.root.add(this.tumblePivot);

    // Soft-body squash-and-stretch centered at COM
    this.bodySquashGroup = new THREE.Group();
    this.tumblePivot.add(this.bodySquashGroup);

    // Offset so local y=0 is the bottom of the giant plush feet!
    this.modelOffset = new THREE.Group();
    this.modelOffset.position.set(0, -11.5, 0);
    this.bodySquashGroup.add(this.modelOffset);

    // ---- 1. LEGS & GIANT PLUSH FEET (0m -> 8.6m) ----
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 2.15, 8.6, 0);

      const legMesh = new THREE.Mesh(new THREE.CapsuleGeometry(1.38, 4.4, 8, 16), fleeceMat);
      legMesh.position.y = -3.3;
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      hip.add(legMesh);

      const footGroup = new THREE.Group();
      footGroup.position.set(0, -7.2, 0.95);
      const footMain = new THREE.Mesh(new THREE.SphereGeometry(1.75, 16, 12), fleeceMat);
      footMain.scale.set(0.84, 0.72, 1.38);
      footMain.castShadow = true;
      footMain.receiveShadow = true;
      footGroup.add(footMain);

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
    this.modelOffset.add(this.leftHip, this.rightHip);

    // ---- 2. PEAR-SHAPED HOLLOW FOAM TORSO (8.2m -> 17.6m) ----
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 8.6, 0);
    this.modelOffset.add(this.torsoPivot);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(4.0, 20, 16), fleeceMat);
    belly.position.set(0, 3.2, 0.3);
    belly.scale.set(1.06, 1.12, 0.96);
    belly.castShadow = true;
    belly.receiveShadow = true;
    this.torsoPivot.add(belly);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(3.45, 20, 16), fleeceMat);
    chest.position.set(0, 6.6, 0.05);
    chest.scale.set(1.08, 1.06, 0.92);
    chest.castShadow = true;
    chest.receiveShadow = true;
    this.torsoPivot.add(chest);

    this._addShaggyFurTufts(this.torsoPivot, furTuftMat, 220, { rx: 3.9, ry: 4.5, rz: 3.5, cy: 4.7 });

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

      const handPivot = new THREE.Group();
      handPivot.position.set(0, -4.1, 0);
      elbow.add(handPivot);

      const palm = new THREE.Mesh(new THREE.SphereGeometry(1.38, 14, 12), fleeceMat);
      palm.scale.set(1.0, 1.05, 0.72);
      palm.castShadow = true;
      handPivot.add(palm);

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
    this.headPivot.position.set(0, 9.2, 0.25);
    this.torsoPivot.add(this.headPivot);

    this.lowerJaw = new THREE.Group();
    this.lowerJaw.position.set(0, 0.6, -0.35);
    this.headPivot.add(this.lowerJaw);

    const jawOuter = new THREE.Mesh(new THREE.SphereGeometry(2.65, 18, 12, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52), fleeceMat);
    jawOuter.position.set(0, 0.35, 1.55);
    jawOuter.scale.set(1.06, 0.72, 1.25);
    jawOuter.castShadow = true;
    this.lowerJaw.add(jawOuter);

    const lowerMouthPlate = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.35, 0.22, 18), feltMouthMat);
    lowerMouthPlate.position.set(0, 0.28, 1.6);
    lowerMouthPlate.scale.set(1.04, 1, 1.2);
    this.lowerJaw.add(lowerMouthPlate);

    const tongue = new THREE.Mesh(new THREE.SphereGeometry(1.32, 14, 10), tongueMat);
    tongue.position.set(0, 0.45, 1.95);
    tongue.scale.set(1.05, 0.28, 1.38);
    this.lowerJaw.add(tongue);

    this.upperHead = new THREE.Group();
    this.upperHead.position.set(0, 1.05, -0.35);
    this.headPivot.add(this.upperHead);

    const upperMouthPlate = new THREE.Mesh(new THREE.CylinderGeometry(2.48, 2.48, 0.22, 18), feltMouthMat);
    upperMouthPlate.position.set(0, 0.08, 1.65);
    upperMouthPlate.scale.set(1.04, 1, 1.22);
    this.upperHead.add(upperMouthPlate);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(2.85, 20, 16), fleeceMat);
    skull.position.set(0, 2.2, 0.8);
    skull.scale.set(1.02, 1.12, 1.18);
    skull.castShadow = true;
    skull.receiveShadow = true;
    this.upperHead.add(skull);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(2.25, 16, 12), fleeceMat);
    snout.position.set(0, 1.0, 2.55);
    snout.scale.set(1.22, 0.56, 0.92);
    snout.castShadow = true;
    this.upperHead.add(snout);

    this._addShaggyFurTufts(this.upperHead, furTuftMat, 85, { rx: 2.8, ry: 1.9, rz: 2.7, cy: 3.85 });

    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.18, 16, 14), noseMat);
    nose.position.set(0, 1.85, 3.85);
    nose.scale.set(0.95, 1.12, 1.15);
    nose.castShadow = true;
    this.upperHead.add(nose);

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

    this.leftPupil = buildEye(this.leftEyeGroup, 0.22);
    this.rightPupil = buildEye(this.rightEyeGroup, -0.22);
    this.upperHead.add(this.leftEyeGroup, this.rightEyeGroup);

    this.leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.9, 6, 10), browMat);
    this.leftBrow.rotation.z = Math.PI / 2 - 0.25;
    this.leftBrow.position.set(-1.18, 4.48, 3.35);
    this.leftBrow.castShadow = true;

    this.rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.9, 6, 10), browMat);
    this.rightBrow.rotation.z = Math.PI / 2 + 0.25;
    this.rightBrow.position.set(1.18, 4.48, 3.35);
    this.rightBrow.castShadow = true;
    this.upperHead.add(this.leftBrow, this.rightBrow);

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
    const geo = new THREE.ConeGeometry(0.58, 1.45, 5);
    geo.translate(0, 0.45, 0);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      const phi = Math.acos(1 - 2 * ((i + 0.5) / count));
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);

      dummy.position.set(nx * bounds.rx, bounds.cy + ny * bounds.ry, nz * bounds.rz);
      dir.set(nx, ny - 0.35, nz).normalize();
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

  applyMaterialProfile(profileKey) {
    if (profileKey === 'waterlogged') {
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
      this.materials.fleece.color.setHex(0xffffff);
      this.materials.fleece.roughness = 0.92;
      this.materials.fleece.sheen = 1.0;
      this.materials.furTuft.color.set(this.primaryColor).lerp(new THREE.Color(this.secondaryColor), 0.25);
    }
  }

  /**
   * Launch this 80-foot Muppet ballistically through the air!
   * Lightweight dry polyfoam gets bigger hang-time & frantic spin than heavy wet/solid modes.
   */
  launchBallistic(vx, vy, vz, tumbleVelX = 4.5, tumbleVelZ = 3.2, spinY = 3.0, profileKey = 'authentic') {
    const massFlightScale = profileKey === 'denseKaiju' ? 0.58 : (profileKey === 'waterlogged' ? 0.78 : 1.12);
    this.physicsMode = 'airborne';
    this.vel.set(vx * massFlightScale, vy * massFlightScale, vz * massFlightScale);
    this.tumbleVelX = tumbleVelX * massFlightScale;
    this.tumbleVelZ = tumbleVelZ * massFlightScale;
    this.spinVelY = spinY * massFlightScale;
    this.groundBounceCount = 0;
    this.recoveryTimer = 0;
    this.armFlailIntensity = 1.15;
    this.browAnger = -0.95; // Wide-eyed Muppet panic mid-air!
    this.mouthVel += 9.5;
    this.eyeJiggle.vx += (Math.random() - 0.5) * 9;
    this.eyeJiggle.vy += (Math.random() - 0.5) * 9;
  }

  /**
   * Slam straight down horizontally onto the street (powerbomb / suplex finish!)
   */
  slamFlat(velDown = -22, horizontalX = 0, horizontalZ = 0, rollDir = 1) {
    this.physicsMode = 'airborne';
    this.vel.set(horizontalX, velDown, horizontalZ);
    this.tumbleX = Math.PI * 0.48;
    this.tumbleZ = rollDir * 0.35;
    this.tumbleVelX = 1.8;
    this.tumbleVelZ = rollDir * 2.2;
    this.groundBounceCount = 0;
    this.recoveryTimer = 0;
    this.armFlailIntensity = 1.1;
    this.browAnger = -1.0;
    this.mouthVel += 10.0;
  }

  triggerSquash(amount = 0.35, isFist = null) {
    if (isFist === 'right') {
      this.rightFistSquish = Math.min(0.76, amount);
    } else if (isFist === 'left') {
      this.leftFistSquish = Math.min(0.76, amount);
    } else {
      this.squash.vy -= amount * 8.2;
      this.squash.vx += amount * 5.6;
      this.squash.vz += amount * 5.6;
    }
    this.headWobble.vx += (Math.random() - 0.5) * 11 * amount;
    this.headWobble.vz += (Math.random() - 0.5) * 12 * amount;
    this.eyeJiggle.vx += (Math.random() - 0.5) * 8.5;
    this.eyeJiggle.vy += (Math.random() - 0.5) * 8.5;
    this.mouthVel += 6.0 + amount * 8.0;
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

  _computeFloorComY() {
    // Exact COM floor height so feet touch y=0 upright AND torso rests flush on asphalt when flat!
    const effAngle = Math.min(Math.PI * 0.5, Math.hypot(this.tumbleX, this.tumbleZ));
    const uprightRadius = 11.5 * Math.abs(Math.cos(effAngle)) + 3.8 * Math.abs(Math.sin(effAngle));
    return uprightRadius * Math.max(0.55, this.squash.y);
  }

  /**
   * Step kinematics, 3D ballistic flight, building wall collisions, and ground plush bounces.
   * Returns any emergent physics collision events (wall slams, street/taxi landings, pole clips).
   */
  update(dt, time, profileKey, city, onDynamicCollision) {
    const p = MATERIAL_PROFILES[profileKey] || MATERIAL_PROFILES.authentic;
    const soft = p.softSquishFactor;
    this.wallHitCooldown = Math.max(0, this.wallHitCooldown - dt);

    if (this.physicsMode === 'airborne') {
      // REAL BALLISTIC FLIGHT WITH AERODYNAMIC DRAG!
      // Giant fuzzy Antron fleece puppets experience substantial air drag (slightly floaty arcs!)
      const gravityEff = profileKey === 'authentic' ? GRAVITY * 1.65 : (profileKey === 'waterlogged' ? GRAVITY * 2.15 : GRAVITY * 2.5);
      const airDrag = profileKey === 'authentic' ? 0.52 : (profileKey === 'waterlogged' ? 0.28 : 0.12);

      this.vel.y -= gravityEff * dt;
      const dragDecay = Math.exp(-airDrag * dt);
      this.vel.x *= dragDecay;
      this.vel.z *= dragDecay;

      this.root.position.x += this.vel.x * dt;
      this.root.position.z += this.vel.z * dt;
      this.comY += this.vel.y * dt;

      // Wild mid-air end-over-end tumble + limb pinwheeling!
      this.tumbleX += this.tumbleVelX * dt;
      this.tumbleZ += this.tumbleVelZ * dt;
      this.root.rotation.y += this.spinVelY * dt;

      this.mouthOpen = 0.85 + Math.sin(time * 24) * 0.15;
      this.armFlailIntensity = 1.25;
      this.pose.lArmPitch = -2.3 + Math.sin(time * 18) * 0.9;
      this.pose.rArmPitch = -2.3 - Math.sin(time * 18) * 0.9;
      this.pose.lLegPitch = Math.sin(time * 20) * 0.95;
      this.pose.rLegPitch = -Math.sin(time * 20) * 0.95;

      // Shed fuzzy lint trail while hurtling through the air!
      if (p.shedsLint && this.vel.length() > 7) {
        this.lintTrailTimer += dt;
        if (this.lintTrailTimer > 0.09) {
          this.lintTrailTimer = 0;
          city.spawnLintBurst(
            new THREE.Vector3(this.root.position.x, this.comY, this.root.position.z),
            new THREE.Color(this.primaryColor).getHex(),
            4
          );
        }
      }

      // 1. SKYSCRAPER CORNER WALL COLLISION CHECK!
      // Corner buildings face the street at ±22.5m; puppet torso radius is ~4.0m -> hits facade around ±18.2m
      if (this.wallHitCooldown <= 0) {
        for (const b of city.buildings) {
          const minX = b.x - b.halfW - 3.6;
          const maxX = b.x + b.halfW + 3.6;
          const minZ = b.z - b.halfD - 3.6;
          const maxZ = b.z + b.halfD + 3.6;

          if (
            this.root.position.x > minX && this.root.position.x < maxX &&
            this.root.position.z > minZ && this.root.position.z < maxZ &&
            this.comY < b.height
          ) {
            // Find shallowest penetration axis to push puppet cleanly out & rebound off the glass/brick!
            const penLeft = Math.abs(this.root.position.x - minX);
            const penRight = Math.abs(maxX - this.root.position.x);
            const penBack = Math.abs(this.root.position.z - minZ);
            const penFront = Math.abs(maxZ - this.root.position.z);
            const minPen = Math.min(penLeft, penRight, penBack, penFront);

            const normal = new THREE.Vector3();
            if (minPen === penLeft) { this.root.position.x = minX; normal.set(-1, 0, 0); }
            else if (minPen === penRight) { this.root.position.x = maxX; normal.set(1, 0, 0); }
            else if (minPen === penBack) { this.root.position.z = minZ; normal.set(0, 0, -1); }
            else { this.root.position.z = maxZ; normal.set(0, 0, 1); }

            const impactSpeed = Math.max(8, Math.abs(this.vel.dot(normal)));
            const hitPos = new THREE.Vector3(
              this.root.position.x - normal.x * 3.5,
              Math.max(5.5, this.comY),
              this.root.position.z - normal.z * 3.5
            );

            // Elastic plush foam wall rebound!
            const wallBounce = profileKey === 'authentic' ? 0.56 : (profileKey === 'waterlogged' ? 0.26 : 0.18);
            const vn = this.vel.dot(normal);
            if (vn < 0) {
              this.vel.addScaledVector(normal, -(1 + wallBounce) * vn);
            }
            this.vel.y = Math.max(this.vel.y * 0.55, 2.5);
            this.tumbleVelX *= -0.6;
            this.tumbleVelZ *= -0.6;
            this.wallHitCooldown = 0.45;

            this.triggerSquash(0.68);
            if (onDynamicCollision) {
              onDynamicCollision(this, hitPos, b.targetType, 'torso', impactSpeed, normal.clone().negate(), 'WALL_SLAM');
            }
            break;
          }
        }
      }

      // Keep inside the outer avenue canyon (±28m)
      if (Math.abs(this.root.position.x) > 25) {
        this.root.position.x = Math.sign(this.root.position.x) * 25;
        this.vel.x *= -0.5;
      }
      if (Math.abs(this.root.position.z) > 25) {
        this.root.position.z = Math.sign(this.root.position.z) * 25;
        this.vel.z *= -0.5;
      }

      // 2. STREET / TAXI / SIDEWALK GROUND IMPACT & PLUSH BOUNCE!
      const floorY = this._computeFloorComY();
      if (this.comY <= floorY) {
        this.comY = floorY;
        const impactSpeed = Math.abs(this.vel.y);
        const groundRestitution = profileKey === 'authentic' ? 0.48 : (profileKey === 'waterlogged' ? 0.18 : 0.10);

        if (impactSpeed > 4.2) {
          this.groundBounceCount++;
          const squashAmt = Math.min(0.66, 0.25 + impactSpeed * 0.024);
          this.triggerSquash(squashAmt);

          const landPos = new THREE.Vector3(this.root.position.x, 1.4, this.root.position.z);
          const nearCar = city.findNearestVehicle(landPos, 8.5);
          const nearPole = city.findNearestPole(landPos, 7.0);

          if (onDynamicCollision && this.groundBounceCount === 1) {
            if (nearCar) {
              onDynamicCollision(this, new THREE.Vector3(nearCar.x, 1.3, nearCar.z), 'carRoof', 'torso', impactSpeed, new THREE.Vector3(0, -1, 0), 'BODY_LANDING');
            } else {
              onDynamicCollision(this, landPos, 'streetProp', 'torso', impactSpeed, new THREE.Vector3(0, -1, 0), 'BODY_LANDING');
            }
            if (nearPole) {
              onDynamicCollision(this, new THREE.Vector3(nearPole.x, 4.0, nearPole.z), 'lamppost', 'armRod', Math.max(9.5, impactSpeed * 0.7), this.vel.clone().normalize(), 'POLE_CLIP');
            }
          }

          // Rebound back into the air like a giant plush sofa cushion!
          if (impactSpeed * groundRestitution > 3.6 && this.groundBounceCount <= 2) {
            this.vel.y = impactSpeed * groundRestitution;
            this.vel.x *= 0.68;
            this.vel.z *= 0.68;
            this.tumbleVelX *= 0.55;
            this.tumbleVelZ *= 0.55;
            this.spinVelY *= 0.5;
          } else {
            // Settle briefly tumbled, then spring energetically back up!
            this.vel.set(this.vel.x * 0.35, 0, this.vel.z * 0.35);
            this.physicsMode = 'tumbled';
            this.recoveryTimer = profileKey === 'authentic' ? 0.52 : 0.75;
          }
        } else {
          this.vel.y = 0;
          this.physicsMode = 'tumbled';
          this.recoveryTimer = 0.35;
        }
      }
    } else if (this.physicsMode === 'tumbled') {
      // Slide to a stop on fuzzy fleece, then BOING spring right back up!
      this.vel.multiplyScalar(Math.exp(-6.5 * dt));
      this.root.position.x = THREE.MathUtils.clamp(this.root.position.x + this.vel.x * dt, -20, 20);
      this.root.position.z = THREE.MathUtils.clamp(this.root.position.z + this.vel.z * dt, -20, 20);

      // Wrap tumble angles toward nearest upright multiple of 2*PI so recovery never unwinds backwards
      this.tumbleX = Math.atan2(Math.sin(this.tumbleX), Math.cos(this.tumbleX));
      this.tumbleZ = Math.atan2(Math.sin(this.tumbleZ), Math.cos(this.tumbleZ));

      this.recoveryTimer -= dt;
      if (this.recoveryTimer <= 0) {
        // Spring rapidly upright!
        this.tumbleX *= Math.exp(-9.5 * dt);
        this.tumbleZ *= Math.exp(-9.5 * dt);
        this.tumbleVelX = 0;
        this.tumbleVelZ = 0;
        this.spinVelY = 0;
        if (Math.hypot(this.tumbleX, this.tumbleZ) < 0.08) {
          this.tumbleX = 0;
          this.tumbleZ = 0;
          this.physicsMode = 'grounded';
          this.triggerSquash(0.24); // Little springy hop back onto feet!
        }
      } else {
        this.tumbleVelX *= Math.exp(-7 * dt);
        this.tumbleVelZ *= Math.exp(-7 * dt);
        this.armFlailIntensity = 0.95;
      }
      this.comY = this._computeFloorComY();
    } else if (this.physicsMode === 'grappled') {
      // Held overhead & kicking wildly in mid-air by the other Muppet!
      this.mouthOpen = 0.88 + Math.sin(time * 26) * 0.14;
      this.armFlailIntensity = 1.3;
      this.browAnger = -1.0;
      this.pose.lArmPitch = -2.4 + Math.sin(time * 22) * 0.7;
      this.pose.rArmPitch = -2.4 - Math.sin(time * 22) * 0.7;
      this.pose.lLegPitch = Math.sin(time * 25) * 1.1;
      this.pose.rLegPitch = -Math.sin(time * 25) * 1.1;
    } else {
      // ---- GROUNDED ENERGETIC MOVEMENT ----
      const toTarget = new THREE.Vector3().subVectors(this.targetPos, this.root.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      // Much faster, energetic Muppet bounding sprint!
      const moveSpeed = profileKey === 'waterlogged' ? 8.2 : 12.8;

      if (dist > 0.35) {
        toTarget.normalize();
        const desiredVx = toTarget.x * moveSpeed;
        const desiredVz = toTarget.z * moveSpeed;
        this.vel.x += (desiredVx - this.vel.x) * Math.min(1, dt * 8.5);
        this.vel.z += (desiredVz - this.vel.z) * Math.min(1, dt * 8.5);
        this.walkPhase += dt * (profileKey === 'waterlogged' ? 7.2 : 10.8);
      } else {
        this.vel.x *= Math.exp(-8.5 * dt);
        this.vel.z *= Math.exp(-8.5 * dt);
      }
      this.root.position.x = THREE.MathUtils.clamp(this.root.position.x + this.vel.x * dt, -18.5, 18.5);
      this.root.position.z = THREE.MathUtils.clamp(this.root.position.z + this.vel.z * dt, -18.5, 18.5);

      // Smooth energetic yaw facing
      let diff = this.facingAngle - this.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.root.rotation.y += diff * Math.min(1, dt * 9.5);

      // Upright spring return
      this.tumbleX *= Math.exp(-10 * dt);
      this.tumbleZ *= Math.exp(-10 * dt);

      const speedRatio = Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 8.5);
      const gaitBounce = Math.abs(Math.sin(this.walkPhase)) * 1.15 * speedRatio;
      this.comY = this._computeFloorComY() + gaitBounce;
    }

    // ---- SOFT-BODY FOAM SPRING OSCILLATORS ----
    const kSquash = profileKey === 'denseKaiju' ? 95 : 38;
    const cSquash = profileKey === 'denseKaiju' ? 14 : 4.6;
    const restY = profileKey === 'waterlogged' ? 0.91 : 1.0;
    const restXZ = profileKey === 'waterlogged' ? 1.05 : 1.0;

    this.squash.vy += (-kSquash * (this.squash.y - restY) - cSquash * this.squash.vy) * dt;
    this.squash.vx += (-kSquash * (this.squash.x - restXZ) - cSquash * this.squash.vx) * dt;
    this.squash.vz += (-kSquash * (this.squash.z - restXZ) - cSquash * this.squash.vz) * dt;

    this.squash.y = THREE.MathUtils.clamp(this.squash.y + this.squash.vy * dt, 0.54, 1.42);
    this.squash.x = THREE.MathUtils.clamp(this.squash.x + this.squash.vx * dt, 0.68, 1.48);
    this.squash.z = THREE.MathUtils.clamp(this.squash.z + this.squash.vz * dt, 0.68, 1.48);

    this.tumblePivot.position.y = this.comY;
    this.tumblePivot.rotation.set(this.tumbleX, 0, this.tumbleZ);
    this.bodySquashGroup.scale.set(this.squash.x, this.squash.y, this.squash.z);

    // Fist foam compression springs back with plush rebound!
    this.rightFistSquish *= Math.exp(-6.0 * dt);
    this.leftFistSquish *= Math.exp(-6.0 * dt);
    const rs = this.rightFistSquish * soft;
    const ls = this.leftFistSquish * soft;
    this.rightHandPivot.scale.set(1 + rs * 0.72, 1 - rs * 0.8, 1 + rs * 0.72);
    this.leftHandPivot.scale.set(1 + ls * 0.72, 1 - ls * 0.8, 1 + ls * 0.72);

    // Head wobble
    this.headWobble.vx += (-26 * this.headWobble.x - 3.4 * this.headWobble.vx) * dt;
    this.headWobble.vz += (-26 * this.headWobble.z - 3.4 * this.headWobble.vz) * dt;
    this.headWobble.x = THREE.MathUtils.clamp(this.headWobble.x + this.headWobble.vx * dt, -0.52, 0.52);
    this.headWobble.z = THREE.MathUtils.clamp(this.headWobble.z + this.headWobble.vz * dt, -0.52, 0.52);

    // Flapping Muppet mouth spring!
    this.mouthVel += (-42 * (this.mouthOpen - 0.16) - 5.0 * this.mouthVel) * dt;
    this.mouthOpen = THREE.MathUtils.clamp(this.mouthOpen + this.mouthVel * dt, 0.04, 1.12);
    this.upperHead.rotation.x = -this.mouthOpen * 0.44 + this.headWobble.x;
    this.lowerJaw.rotation.x = this.mouthOpen * 0.58;
    this.headPivot.rotation.z = this.headWobble.z;

    // Googly eye pupil jiggle
    this.eyeJiggle.vx += (-54 * this.eyeJiggle.x - 4.5 * this.eyeJiggle.vx) * dt;
    this.eyeJiggle.vy += (-54 * this.eyeJiggle.y - 4.5 * this.eyeJiggle.vy) * dt;
    this.eyeJiggle.x = THREE.MathUtils.clamp(this.eyeJiggle.x + this.eyeJiggle.vx * dt, -0.28, 0.28);
    this.eyeJiggle.y = THREE.MathUtils.clamp(this.eyeJiggle.y + this.eyeJiggle.vy * dt, -0.28, 0.28);
    this.leftPupil.position.x = 0.22 + this.eyeJiggle.x;
    this.leftPupil.position.y = 0.05 + this.eyeJiggle.y;
    this.rightPupil.position.x = -0.22 - this.eyeJiggle.x * 0.85;
    this.rightPupil.position.y = 0.05 - this.eyeJiggle.y * 0.85;

    // Expressive eyebrows
    this.leftBrow.rotation.z = Math.PI / 2 - 0.36 * this.browAnger;
    this.rightBrow.rotation.z = Math.PI / 2 + 0.36 * this.browAnger;
    this.leftBrow.position.y = 4.52 - this.browAnger * 0.24;
    this.rightBrow.position.y = 4.52 - this.browAnger * 0.24;

    // ---- LIMB ARTICULATION & FRANTIC MUPPET FLAIL ----
    const speedRatio = this.physicsMode === 'grounded' ? Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 8.5) : 0;
    const gaitSwing = Math.sin(this.walkPhase) * 0.72 * speedRatio;

    this.leftHip.rotation.x = gaitSwing + this.pose.lLegPitch;
    this.rightHip.rotation.x = -gaitSwing + this.pose.rLegPitch;

    this.torsoPivot.rotation.x = this.pose.torsoLeanX + Math.sin(this.walkPhase * 2) * 0.06 * speedRatio;
    this.torsoPivot.rotation.z = this.pose.torsoLeanZ + Math.cos(this.walkPhase) * 0.12 * speedRatio;
    this.torsoPivot.rotation.y = this.pose.torsoTwist;

    const flail = Math.sin(time * 17 + (this.id === 'barnaby' ? 0 : 1.7)) * this.armFlailIntensity;
    this.leftShoulder.rotation.x = this.pose.lArmPitch - gaitSwing * 0.55 + flail * 0.42;
    this.leftShoulder.rotation.z = this.pose.lArmRoll + Math.abs(flail) * 0.52;
    this.leftElbow.rotation.x = -Math.abs(this.pose.lElbow + flail * 0.55);

    this.rightShoulder.rotation.x = this.pose.rArmPitch + gaitSwing * 0.55 - flail * 0.42;
    this.rightShoulder.rotation.z = this.pose.rArmRoll - Math.abs(flail) * 0.52;
    this.rightElbow.rotation.x = -Math.abs(this.pose.rElbow - flail * 0.55);

    // Track hand velocities for aerodynamic wind wakes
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
 * High-energy rampage & wrestling choreographer!
 * The two 80-foot Muppets sprint, grapple, hoist each other overhead, hurl each other
 * across Midtown into glass skyscrapers, execute flying spear tackles, sky-high suplex
 * body slams, launching uppercuts, and jump-stomps onto NYC taxis — with EVERY hit,
 * wall collision, and street landing resolved by the authentic Muppet physics engine.
 */
export class MuppetBattleDirector {
  constructor(scene, city, onImpactCallback) {
    this.scene = scene;
    this.city = city;
    this.onImpact = onImpactCallback;
    this.profileKey = 'authentic';

    this.barnaby = new MuppetPuppet(scene, {
      id: 'barnaby',
      name: 'Barnaby (80ft Orange Monster)',
      primaryColor: '#eb6521',
      secondaryColor: '#bf3e0f',
      noseColor: '#7a2c8a',
      accentColor: '#19a89d',
      browColor: '#4c1d6b',
      startX: -10.5,
      startZ: -4.0,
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
      startX: 10.5,
      startZ: 4.0,
      startRot: -Math.PI * 0.55,
      hasBoa: true,
      hasEars: true,
    });

    this.puppets = [this.barnaby, this.growlda];

    this.currentAction = null;
    this.actionTimer = 0;
    this.phaseFlags = {};
    this.cycleIndex = 0;
    this.attackerToggle = 0;

    // Kick off immediately with a wild flying spear tackle!
    this.startAction('SPEAR_TACKLE');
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

  _resetPuppetForAction(p) {
    if (p.physicsMode === 'grappled') {
      p.physicsMode = 'grounded';
      p.tumbleX = 0;
      p.tumbleZ = 0;
    }
    p.armFlailIntensity = 0.45;
    p.browAnger = 0.78;
    p.pose.lLegPitch = 0;
    p.pose.rLegPitch = 0;
    p.pose.torsoLeanX = 0;
    p.pose.torsoLeanZ = 0;
    p.pose.torsoTwist = 0;
    p.pose.lArmPitch = -0.4;
    p.pose.rArmPitch = -0.4;
    p.pose.lArmRoll = 0.4;
    p.pose.rArmRoll = -0.4;
  }

  startAction(type) {
    this.attackerToggle = (this.attackerToggle + 1) % 2;
    const attacker = this.attackerToggle === 0 ? this.barnaby : this.growlda;
    const victim = attacker === this.barnaby ? this.growlda : this.barnaby;

    this.currentAction = { type, attacker, victim };
    this.actionTimer = 0;
    this.phaseFlags = {};

    this._resetPuppetForAction(this.barnaby);
    this._resetPuppetForAction(this.growlda);

    if (type === 'SPEAR_TACKLE') {
      // Attacker backs up slightly then CHARGES and LEAPS horizontally into a full-body spear tackle!
      attacker.targetPos.set(-13.5, 0, -9.5);
      victim.targetPos.set(3.5, 0, 2.5);
      this.currentAction.duration = 4.2;
    } else if (type === 'OVERHEAD_HURL') {
      // Attacker grabs victim, hoists them 35ft overhead, and HURLS them straight into a glass skyscraper!
      attacker.targetPos.set(-2.5, 0, 1.5);
      victim.targetPos.set(2.5, 0, -1.5);
      // Aim throw straight toward one of the 4 corner skyscrapers!
      const corners = [
        new THREE.Vector3(-22.5, 16, -22.5), // NW Metro Glass Tower
        new THREE.Vector3(22.5, 15, -22.5),  // NE Henson Mercantile
        new THREE.Vector3(-22.5, 16, 22.5),  // SW Apex Financial Glass
        new THREE.Vector3(22.5, 14, 22.5),   // SE Grand Arcade & Plaza
      ];
      this.currentAction.throwTarget = corners[this.cycleIndex % corners.length];
      this.currentAction.duration = 4.6;
    } else if (type === 'SUPLEX_BODY_SLAM') {
      // Grapple, leap sky-high together, and POWERBOMB / BODY SLAM flat into the center intersection taxis!
      attacker.targetPos.set(-2.2, 0, 3.2);
      victim.targetPos.set(1.8, 0, 5.2);
      this.currentAction.duration = 4.4;
    } else if (type === 'MEGA_UPPERCUT') {
      // Rapid slap-slap exchange followed by a giant uppercut launching the opponent 22m skyward!
      attacker.targetPos.set(-3.2, 0, 0.5);
      victim.targetPos.set(3.2, 0, -0.5);
      this.currentAction.duration = 4.5;
    } else if (type === 'FLYING_DROPKICK') {
      // Attacker leaps feet-first in a wild Muppet dropkick sending victim crashing through streetlamps & umbrellas!
      attacker.targetPos.set(-11.0, 0, -10.5);
      victim.targetPos.set(5.5, 0, 5.5);
      this.currentAction.duration = 4.2;
    } else if (type === 'TAXI_STOMP') {
      // Attacker leaps 9m high and cannonball-stomps a yellow taxi while the other rushes in!
      attacker.targetPos.set(-4.2, 0, 7.5);
      victim.targetPos.set(9.0, 0, -4.5);
      this.currentAction.duration = 3.8;
    } else if (type === 'BUILDING_HAYMAKER') {
      // Sprints right up to NW Glass Tower and unleashes a full-spin haymaker!
      attacker.targetPos.set(-14.8, 0, -14.8);
      victim.targetPos.set(6.5, 0, 5.5);
      this.currentAction.targetCorner = new THREE.Vector3(-22.4, 15.5, -22.4);
      this.currentAction.duration = 3.8;
    }
  }

  _pickNextAction() {
    const sequence = [
      'OVERHEAD_HURL',
      'SPEAR_TACKLE',
      'SUPLEX_BODY_SLAM',
      'MEGA_UPPERCUT',
      'TAXI_STOMP',
      'FLYING_DROPKICK',
      'OVERHEAD_HURL',
      'BUILDING_HAYMAKER',
    ];
    const next = sequence[this.cycleIndex % sequence.length];
    this.cycleIndex++;
    this.startAction(next);
  }

  _emitImpact(puppet, worldPos, targetType, bodyPart, impactSpeedMS, impactDir, eventTag = null) {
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
        eventTag,
      });
    }
    return result;
  }

  update(dt, time) {
    this.actionTimer += dt;
    const t = this.actionTimer;
    const act = this.currentAction;
    const { attacker, victim } = act;

    // Face each other whenever grounded
    const aToV = Math.atan2(
      victim.root.position.x - attacker.root.position.x,
      victim.root.position.z - attacker.root.position.z
    );
    if (attacker.physicsMode === 'grounded') attacker.facingAngle = aToV;
    if (victim.physicsMode === 'grounded') victim.facingAngle = aToV + Math.PI;

    // ---- 1. FLYING SPEAR TACKLE! ----
    if (act.type === 'SPEAR_TACKLE') {
      if (t < 0.85) {
        // Sprint furiously toward victim, leaning forward!
        attacker.targetPos.copy(victim.root.position);
        attacker.pose.torsoLeanX = 0.42;
        attacker.pose.lArmPitch = -1.3;
        attacker.pose.rArmPitch = -1.3;
        attacker.armFlailIntensity = 0.75;
        attacker.mouthOpen = 0.85;
        victim.armFlailIntensity = 0.8;
        victim.pose.lArmPitch = -2.2;
        victim.pose.rArmPitch = -2.2;
      } else if (!this.phaseFlags.leaped && t >= 0.85) {
        // LAUNCH HORIZONTALLY INTO FLYING TACKLE!
        this.phaseFlags.leaped = true;
        const dir = new THREE.Vector3().subVectors(victim.root.position, attacker.root.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) dir.set(1, 0, 1);
        dir.normalize();
        attacker.launchBallistic(dir.x * 26, 9.5, dir.z * 26, 2.2, 0.4, 0, this.profileKey);
        attacker.tumbleX = 1.15; // Horizontal flying spear pose!
        this.currentAction.tackleDir = dir;
        if (this.onImpact) {
          this.onImpact({ puppet: attacker, worldPos: attacker.getTorsoWorldPos(), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      }

      // Mid-air impact with victim!
      const distXZ = Math.hypot(
        attacker.root.position.x - victim.root.position.x,
        attacker.root.position.z - victim.root.position.z
      );
      if (this.phaseFlags.leaped && !this.phaseFlags.hit && (distXZ < 7.2 || t > 1.35)) {
        this.phaseFlags.hit = true;
        const dir = this.currentAction.tackleDir || new THREE.Vector3(0.7, 0, 0.7);
        const midPos = new THREE.Vector3().addVectors(attacker.root.position, victim.root.position).multiplyScalar(0.5);
        midPos.y = 12.5;

        this._emitImpact(attacker, midPos, 'muppet', 'torso', 19.5, dir, 'TACKLE_HIT');
        attacker.triggerSquash(0.55);
        victim.triggerSquash(0.68);
        this.city.spawnLintBurst(midPos, new THREE.Color(victim.primaryColor).getHex(), 28);

        // SEND VICTIM HURTLING ACROSS MIDTOWN INTO THE CORNER SKYSCRAPER & PLAZA!
        victim.launchBallistic(dir.x * 30, 15.5, dir.z * 30, 6.2, 4.8, 5.0, this.profileKey);
        // Attacker rebounds slightly & rolls through!
        attacker.vel.set(dir.x * 8, 6.5, dir.z * 8);
        attacker.tumbleVelX = 4.2;
      }
    }

    // ---- 2. GRAPPLE, HOIST OVERHEAD & HURL INTO SKYSCRAPER! ----
    else if (act.type === 'OVERHEAD_HURL') {
      if (t < 0.9) {
        // Rush into clinch!
        const mid = new THREE.Vector3().addVectors(attacker.root.position, victim.root.position).multiplyScalar(0.5);
        attacker.targetPos.set(mid.x - 1.5, 0, mid.z);
        victim.targetPos.set(mid.x + 1.5, 0, mid.z);
        attacker.pose.lArmPitch = -1.6;
        attacker.pose.rArmPitch = -1.6;
        attacker.mouthOpen = 0.75;
      } else if (t < 1.85) {
        // HOIST SCREAMING 80-FOOT VICTIM HIGH OVERHEAD!
        if (!this.phaseFlags.grabbed) {
          this.phaseFlags.grabbed = true;
          victim.physicsMode = 'grappled';
          attacker.triggerSquash(0.28);
          if (this.onImpact) {
            this.onImpact({ puppet: victim, worldPos: victim.getTorsoWorldPos(), result: null, eventTag: 'GRAPPLE_LIFT' });
          }
        }
        const liftProgress = Math.min(1, (t - 0.9) / 0.55);
        const throwCorner = act.throwTarget;
        attacker.facingAngle = Math.atan2(
          throwCorner.x - attacker.root.position.x,
          throwCorner.z - attacker.root.position.z
        );
        attacker.pose.lArmPitch = -2.95;
        attacker.pose.rArmPitch = -2.95;
        attacker.pose.lArmRoll = 0.2;
        attacker.pose.rArmRoll = -0.2;
        attacker.pose.torsoLeanX = -0.28 * liftProgress;
        attacker.armFlailIntensity = 0.2;
        attacker.mouthOpen = 0.85;

        // Position victim horizontally right above attacker's upstretched fuzzy hands!
        const fwdX = Math.sin(attacker.root.rotation.y);
        const fwdZ = Math.cos(attacker.root.rotation.y);
        victim.root.position.set(
          attacker.root.position.x + fwdX * 1.2,
          0,
          attacker.root.position.z + fwdZ * 1.2
        );
        victim.comY = THREE.MathUtils.lerp(13.0, 26.5, liftProgress);
        victim.tumbleX = Math.PI * 0.52;
        victim.tumbleZ = Math.sin(time * 22) * 0.25;
        victim.root.rotation.y = attacker.root.rotation.y + Math.PI * 0.5;
      } else if (!this.phaseFlags.thrown) {
        // HURL VICTIM LIKE A GIANT BEANBAG STRAIGHT INTO THE SKYSCRAPER!
        this.phaseFlags.thrown = true;
        const throwCorner = act.throwTarget;
        const dir = new THREE.Vector3(
          throwCorner.x - attacker.root.position.x,
          0,
          throwCorner.z - attacker.root.position.z
        ).normalize();

        attacker.pose.lArmPitch = -1.1;
        attacker.pose.rArmPitch = -1.1;
        attacker.pose.torsoLeanX = 0.45;
        attacker.triggerSquash(0.32);

        victim.launchBallistic(dir.x * 34, 13.5, dir.z * 34, 7.5, 5.2, 6.0, this.profileKey);
        this.city.spawnLintBurst(
          new THREE.Vector3(attacker.root.position.x, 24, attacker.root.position.z),
          new THREE.Color(victim.primaryColor).getHex(),
          18
        );
        if (this.onImpact) {
          this.onImpact({ puppet: victim, worldPos: new THREE.Vector3(victim.root.position.x, victim.comY, victim.root.position.z), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      } else {
        // Attacker cheers & taunts while watching victim bounce off the building!
        attacker.pose.lArmPitch = -2.4;
        attacker.pose.rArmPitch = -2.4;
        attacker.armFlailIntensity = 0.85;
      }
    }

    // ---- 3. SKY-HIGH SUPLEX / POWERBOMB BODY SLAM! ----
    else if (act.type === 'SUPLEX_BODY_SLAM') {
      if (t < 0.85) {
        attacker.targetPos.set(-1.5, 0, 5.0);
        victim.targetPos.set(1.5, 0, 5.8);
        attacker.pose.lArmPitch = -1.5;
        attacker.pose.rArmPitch = -1.5;
      } else if (t < 1.8) {
        // Both leap high into the air in a spinning wrestling slam!
        if (!this.phaseFlags.grabbed) {
          this.phaseFlags.grabbed = true;
          victim.physicsMode = 'grappled';
        }
        const u = (t - 0.85) / 0.95; // 0 -> 1
        const arcY = Math.sin(u * Math.PI) * 16.5; // Soars 16.5m above the street!
        const slamX = THREE.MathUtils.lerp(0, -4.0, u);
        const slamZ = THREE.MathUtils.lerp(5.2, 7.2, u); // Right over the intersection taxis!

        attacker.root.position.set(slamX, 0, slamZ);
        attacker.comY = 11.5 + arcY;
        attacker.tumbleX = -u * Math.PI * 0.42;
        attacker.pose.lArmPitch = -2.4;
        attacker.pose.rArmPitch = -2.4;

        victim.root.position.set(slamX + 1.5, 0, slamZ + 1.0);
        victim.comY = 13.5 + arcY * 1.12;
        victim.tumbleX = Math.PI * 0.55 + u * 2.2;
        victim.tumbleZ = Math.PI * 0.25;
      } else if (!this.phaseFlags.slammed) {
        // DRIVE VICTIM STRAIGHT DOWN INTO THE ASPHALT & YELLOW TAXIS!
        this.phaseFlags.slammed = true;
        victim.slamFlat(-28, 4.5, 3.5, 1);
        attacker.launchBallistic(-7.5, 10.5, -5.5, -2.5, 1.5, 0, this.profileKey);
        attacker.triggerSquash(0.45);
        if (this.onImpact) {
          this.onImpact({ puppet: victim, worldPos: new THREE.Vector3(victim.root.position.x, victim.comY, victim.root.position.z), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      }
    }

    // ---- 4. FURIOUS SLAP-FLURRY INTO SKY-HIGH MEGA UPPERCUT! ----
    else if (act.type === 'MEGA_UPPERCUT') {
      if (t < 1.15) {
        // Rapid windmill Muppet slap-exchange!
        attacker.targetPos.set(-3.0, 0, 0.5);
        victim.targetPos.set(3.0, 0, -0.5);
        attacker.armFlailIntensity = 1.05;
        victim.armFlailIntensity = 1.05;
        attacker.pose.lArmPitch = -1.6;
        attacker.pose.rArmPitch = -1.6;
        victim.pose.lArmPitch = -1.6;
        victim.pose.rArmPitch = -1.6;
        attacker.mouthOpen = 0.8;
        victim.mouthOpen = 0.8;

        if (!this.phaseFlags.slap1 && t > 0.65) {
          this.phaseFlags.slap1 = true;
          const mid = new THREE.Vector3(0, 14, 0);
          this._emitImpact(victim, mid, 'muppet', 'fist', 13.5, new THREE.Vector3(-1, 0, 0));
          attacker.triggerSquash(0.32);
          victim.triggerSquash(0.45, 'left');
        }
      } else if (t < 1.55) {
        // Deep crouching wind-up for MEGA UPPERCUT!
        attacker.pose.torsoLeanX = 0.35;
        attacker.pose.torsoTwist = -0.95;
        attacker.pose.rArmPitch = 0.65;
        attacker.squash.y = 0.84;
      } else if (!this.phaseFlags.uppercut) {
        // BOOM — SKY-HIGH UPPERCUT LAUNCH!!
        this.phaseFlags.uppercut = true;
        attacker.pose.torsoLeanX = -0.35;
        attacker.pose.torsoTwist = 0.95;
        attacker.pose.rArmPitch = -3.1;
        attacker.triggerSquash(0.55, 'right');

        const hitPos = victim.getTorsoWorldPos();
        const dir = new THREE.Vector3().subVectors(victim.root.position, attacker.root.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
        dir.normalize();

        this._emitImpact(attacker, hitPos, 'muppet', 'fist', 21.5, dir, 'UPPERCUT_LAUNCH');
        victim.triggerSquash(0.65);
        this.city.spawnLintBurst(hitPos, new THREE.Color(victim.primaryColor).getHex(), 32);

        // Launches 80-ft puppet 20+ meters into the air doing frantic backflips!
        victim.launchBallistic(dir.x * 24, 24.5, dir.z * 24, -8.5, 4.2, 7.0, this.profileKey);
        if (this.onImpact) {
          this.onImpact({ puppet: victim, worldPos: hitPos, result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      } else {
        attacker.pose.rArmPitch = -2.6;
        attacker.armFlailIntensity = 0.7;
      }
    }

    // ---- 5. FLYING DOUBLE-FOOT MUPPET DROPKICK! ----
    else if (act.type === 'FLYING_DROPKICK') {
      if (t < 0.75) {
        attacker.targetPos.copy(victim.root.position);
        attacker.armFlailIntensity = 0.85;
        attacker.mouthOpen = 0.88;
      } else if (!this.phaseFlags.kicked) {
        this.phaseFlags.kicked = true;
        const dir = new THREE.Vector3().subVectors(victim.root.position, attacker.root.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) dir.set(0.7, 0, 0.7);
        dir.normalize();
        this.currentAction.kickDir = dir;

        // Leap feet-first horizontally through the air!
        attacker.launchBallistic(dir.x * 25, 11.5, dir.z * 25, -2.5, 0.6, 0, this.profileKey);
        attacker.tumbleX = -1.35; // Feet pointed forward!
        attacker.pose.lLegPitch = -0.6;
        attacker.pose.rLegPitch = -0.6;
        if (this.onImpact) {
          this.onImpact({ puppet: attacker, worldPos: attacker.getTorsoWorldPos(), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      }

      const distXZ = Math.hypot(
        attacker.root.position.x - victim.root.position.x,
        attacker.root.position.z - victim.root.position.z
      );
      if (this.phaseFlags.kicked && !this.phaseFlags.hit && (distXZ < 7.8 || t > 1.25)) {
        this.phaseFlags.hit = true;
        const dir = this.currentAction.kickDir || new THREE.Vector3(0.7, 0, 0.7);
        const midPos = new THREE.Vector3().addVectors(attacker.root.position, victim.root.position).multiplyScalar(0.5);
        midPos.y = 13.0;

        this._emitImpact(attacker, midPos, 'muppet', 'foot', 20.5, dir, 'DROPKICK_HIT');
        victim.triggerSquash(0.68);
        this.city.spawnLintBurst(midPos, new THREE.Color(victim.primaryColor).getHex(), 30);

        // Victim goes flying sideways into the SE traffic signal & cafe plaza; attacker bounces backwards!
        victim.launchBallistic(dir.x * 32, 14.5, dir.z * 32, 6.8, -5.5, 5.5, this.profileKey);
        attacker.vel.set(-dir.x * 12, 8.5, -dir.z * 12);
        attacker.tumbleVelX = -4.0;
      }
    }

    // ---- 6. LEAPING CANNONBALL TAXI STOMP! ----
    else if (act.type === 'TAXI_STOMP') {
      if (t < 0.85) {
        attacker.pose.rLegPitch = -1.15;
        attacker.pose.lArmPitch = -2.2;
        attacker.pose.rArmPitch = -2.2;
        attacker.mouthOpen = 0.88;
        victim.armFlailIntensity = 0.8;
      } else if (!this.phaseFlags.jumped) {
        this.phaseFlags.jumped = true;
        // Big energetic 80-ft jump right over the intersection taxi!
        attacker.launchBallistic(
          (-4.2 - attacker.root.position.x) * 1.4,
          17.5,
          (7.5 - attacker.root.position.z) * 1.4,
          0.35, 0, 0,
          this.profileKey
        );
        if (this.onImpact) {
          this.onImpact({ puppet: attacker, worldPos: attacker.getTorsoWorldPos(), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      } else if (!this.phaseFlags.stomped && t > 1.75) {
        this.phaseFlags.stomped = true;
        const stompPos = new THREE.Vector3(-4.2, 1.2, 7.5);
        const res = this._emitImpact(attacker, stompPos, 'carRoof', 'foot', 14.5, new THREE.Vector3(0, -1, 0), 'TAXI_STOMP');
        attacker.triggerSquash(res.foamSquishStrain * 0.85);
        attacker.browAnger = res.structuralBroken ? 0.95 : -0.8;
      }
    }

    // ---- 7. FULL-SPIN BUILDING HAYMAKER! ----
    else if (act.type === 'BUILDING_HAYMAKER') {
      const corner = act.targetCorner;
      if (attacker.physicsMode === 'grounded') {
        attacker.facingAngle = Math.atan2(
          corner.x - attacker.root.position.x,
          corner.z - attacker.root.position.z
        );
      }
      if (t < 1.15) {
        attacker.pose.rArmPitch = -1.75;
        attacker.pose.rArmRoll = -1.45;
        attacker.pose.torsoTwist = -0.95;
        attacker.mouthOpen = 0.85;
      } else if (t < 1.65) {
        attacker.pose.rArmPitch = -1.55;
        attacker.pose.rArmRoll = 0.45;
        attacker.pose.torsoTwist = 0.85;
        attacker.pose.torsoLeanX = 0.32;
        if (!this.phaseFlags.punched && t > 1.32) {
          this.phaseFlags.punched = true;
          const dir = new THREE.Vector3().subVectors(corner, attacker.root.position).normalize();
          const res = this._emitImpact(attacker, corner, 'curtainGlass', 'fist', 18.2, dir, 'TOWER_PUNCH');
          attacker.triggerSquash(res.foamSquishStrain, 'right');
          attacker.browAnger = res.structuralBroken ? 0.95 : -0.9;
          // Dry foam punch bounces the attacker slightly backward in surprise!
          if (!res.structuralBroken) {
            attacker.launchBallistic(-dir.x * 11, 7.5, -dir.z * 11, -2.5, 0.8, 0, this.profileKey);
          }
        }
      }
    }

    // ---- STEP BOTH PUPPETS & DYNAMIC WALL/GROUND COLLISIONS ----
    const handleDynamicCollision = (puppet, hitPos, targetType, bodyPart, speed, dir, tag) => {
      this._emitImpact(puppet, hitPos, targetType, bodyPart, speed, dir, tag);
    };

    for (const p of this.puppets) {
      p.update(dt, time, this.profileKey, this.city, handleDynamicCollision);
      const speedR = p.rightHandVel.length();
      const speedL = p.leftHandVel.length();
      const bodySpeed = p.vel.length();
      const maxSpeed = Math.max(speedR, speedL, bodySpeed * 1.15);
      if (maxSpeed > 4.5) {
        const limbPos = bodySpeed > speedR && bodySpeed > speedL
          ? new THREE.Vector3(p.root.position.x, p.comY, p.root.position.z)
          : (speedR > speedL ? p.getRightHandWorldPos() : p.getLeftHandWorldPos());
        const windDir = (bodySpeed > speedR ? p.vel : (speedR > speedL ? p.rightHandVel : p.leftHandVel)).clone().normalize();
        const gust = computeAirGustMS(maxSpeed, 6.0, this.profileKey);
        this.city.applyWindGust(limbPos, windDir, gust, dt);
      }
    }

    if (t >= act.duration) {
      this._pickNextAction();
    }
  }
}
