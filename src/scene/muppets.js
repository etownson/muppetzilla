import * as THREE from 'three';
import { createAntronFleeceTextures } from './textures.js';
import { solveImpact, computeAirGustMS, MATERIAL_PROFILES, GRAVITY } from '../physics/muppetPhysics.js';

/**
 * Anthropomorphic 80-foot (24.38 m) Muppet-material Titan!
 *
 * Constructed from authentic Muppet materials (Antron fleece, reticulated open-cell
 * polyurethane foam, Dacron poly-fil, stitched felt garments, hollow styrene eyes,
 * split felt jaw) — with NO puppeteer arm-rods or rod-puppet wobble.
 *
 * Features full humanoid skeletal articulation (pelvis, spine, chest, neck, hips,
 * knees, ankles, shoulders, elbows, curling fists) driven by athletic human-like
 * biomechanics plus true 3D ballistic flight, skyscraper rebounds, and foam bounces.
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
    this.vestColor = config.vestColor;
    this.pantsColor = config.pantsColor;
    this.shoeColor = config.shoeColor;
    this.hasEars = !!config.hasEars;
    this.hasBowtie = !!config.hasBowtie;
    this.hasCollar = !!config.hasCollar;

    // World footprint root (X, 0, Z) + yaw
    this.root = new THREE.Group();
    this.root.position.set(config.startX, 0, config.startZ);
    this.root.rotation.y = config.startRot || 0;
    this.scene.add(this.root);

    // 3D Ballistic Center-of-Mass Physics State
    this.comY = 11.8;
    this.vel = new THREE.Vector3();
    this.targetPos = new THREE.Vector3(config.startX, 0, config.startZ);
    this.facingAngle = config.startRot || 0;
    this.lookTarget = new THREE.Vector3(0, 14, 0);
    this.runPhase = Math.random() * Math.PI * 2;
    this.breathPhase = Math.random() * Math.PI * 2;

    // Ballistic / Tumble / Grappled / Athletic Get-Up state
    this.physicsMode = 'grounded'; // 'grounded' | 'airborne' | 'tumbled' | 'gettingUp' | 'grappled'
    this.tumbleX = 0;
    this.tumbleZ = 0;
    this.tumbleVelX = 0;
    this.tumbleVelZ = 0;
    this.spinVelY = 0;
    this.recoveryTimer = 0;
    this.getUpProgress = 0;
    this.wallHitCooldown = 0;
    this.groundBounceCount = 0;
    this.lintTrailTimer = 0;

    // Soft-body foam spring oscillators
    this.squash = { x: 1, y: 1, z: 1, vx: 0, vy: 0, vz: 0 };
    this.leftFistSquish = 0;
    this.rightFistSquish = 0;
    this.headWobble = { x: 0, z: 0, vx: 0, vz: 0 };
    this.mouthOpen = 0.14;
    this.mouthVel = 0;
    this.eyeJiggle = { x: 0, y: 0, vx: 0, vy: 0 };
    this.browAnger = 0.65;

    // Target & smoothed humanoid joint angles (athletic human-like interpolation!)
    this.targetPose = this._makeNeutralPose();
    this.curPose = this._makeNeutralPose();

    this.prevRightHandWorld = new THREE.Vector3();
    this.prevLeftHandWorld = new THREE.Vector3();
    this.rightHandVel = new THREE.Vector3();
    this.leftHandVel = new THREE.Vector3();

    this.materials = {};
    this._buildAnthropomorphicMesh();

    this.root.updateMatrixWorld(true);
    this.rightHandPivot.getWorldPosition(this.prevRightHandWorld);
    this.leftHandPivot.getWorldPosition(this.prevLeftHandWorld);
  }

  _makeNeutralPose() {
    return {
      pelvisDrop: 0.42, // Athletic slight knee bend (meters)
      pelvisYaw: 0,
      spinePitch: 0.10,
      spineRoll: 0,
      spineTwist: 0,
      lHipX: -0.32, lHipZ: -0.06, lKnee: 0.62, lAnkle: -0.26,
      rHipX: -0.24, rHipZ: 0.06, rKnee: 0.52, rAnkle: -0.24,
      lShoulderX: -0.95, lShoulderZ: 0.32, lElbow: -1.45, lFist: 0.85,
      rShoulderX: -1.05, rShoulderZ: -0.32, rElbow: -1.55, rFist: 0.85,
      neckPitch: 0.0, neckYaw: 0.0,
    };
  }

  _buildAnthropomorphicMesh() {
    const fleeceTex = createAntronFleeceTextures(this.primaryColor, this.secondaryColor);

    // Rich sunlit Antron Fleece PBR material with warm fuzzy rim-sheen!
    const fleeceMat = new THREE.MeshPhysicalMaterial({
      map: fleeceTex.map,
      bumpMap: fleeceTex.bumpMap,
      bumpScale: 0.24,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(this.primaryColor).lerp(new THREE.Color(0xfff4e0), 0.52),
    });
    this.materials.fleece = fleeceMat;

    const furTuftMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(this.primaryColor).lerp(new THREE.Color(this.secondaryColor), 0.22),
      roughness: 0.94,
      sheen: 0.95,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xfff5e6),
    });
    this.materials.furTuft = furTuftMat;

    // Stitched heavy wool-felt anthropomorphic garments
    const vestMat = new THREE.MeshPhysicalMaterial({
      color: this.vestColor,
      roughness: 0.88,
      metalness: 0.04,
      sheen: 0.65,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0xdbe5f0),
    });
    this.materials.vest = vestMat;

    const pantsMat = new THREE.MeshPhysicalMaterial({
      color: this.pantsColor,
      roughness: 0.9,
      sheen: 0.45,
      sheenRoughness: 0.85,
    });
    this.materials.pants = pantsMat;

    const shoeMat = new THREE.MeshStandardMaterial({ color: this.shoeColor, roughness: 0.76 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.88 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.65 });
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0xd9a838, roughness: 0.35, metalness: 0.6 });

    const feltMouthMat = new THREE.MeshStandardMaterial({ color: 0x4f0a13, roughness: 0.96 });
    const tongueMat = new THREE.MeshStandardMaterial({ color: 0xe65c73, roughness: 0.88 });
    const noseMat = new THREE.MeshPhysicalMaterial({
      color: this.noseColor,
      roughness: 0.84,
      sheen: 0.88,
      sheenColor: new THREE.Color(0xffffff),
    });
    const browMat = new THREE.MeshPhysicalMaterial({
      color: this.browColor,
      roughness: 0.92,
      sheen: 0.92,
      sheenColor: new THREE.Color(0xffffff),
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: this.accentColor,
      roughness: 0.8,
      sheen: 0.8,
      sheenColor: new THREE.Color(0xffffff),
    });
    const eyeWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xfbfaf5,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.95 });

    // Center-of-mass pivot for airborne tumbling & slams
    this.tumblePivot = new THREE.Group();
    this.tumblePivot.position.set(0, 11.8, 0);
    this.root.add(this.tumblePivot);

    this.bodySquashGroup = new THREE.Group();
    this.tumblePivot.add(this.bodySquashGroup);

    this.modelOffset = new THREE.Group();
    this.modelOffset.position.set(0, -11.8, 0);
    this.bodySquashGroup.add(this.modelOffset);

    // ---- 1. ARTICULATED PELVIS (y = 10.6m standing upright) ----
    this.pelvisPivot = new THREE.Group();
    this.pelvisPivot.position.set(0, 10.6, 0);
    this.modelOffset.add(this.pelvisPivot);

    const pelvisMesh = new THREE.Mesh(new THREE.SphereGeometry(3.0, 18, 14), pantsMat);
    pelvisMesh.scale.set(1.16, 0.78, 0.92);
    pelvisMesh.position.y = 0.25;
    pelvisMesh.castShadow = true;
    pelvisMesh.receiveShadow = true;
    this.pelvisPivot.add(pelvisMesh);

    // Stitched felt belt & brass buckle
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 0.72, 20), beltMat);
    belt.scale.set(1.06, 1, 0.86);
    belt.position.y = 1.1;
    belt.castShadow = true;
    this.pelvisPivot.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.88, 0.35), buckleMat);
    buckle.position.set(0, 1.1, 2.75);
    this.pelvisPivot.add(buckle);

    // ---- 2. FULL TWO-SEGMENT ARTICULATED HUMANOID LEGS (HIP -> KNEE -> ANKLE -> SNEAKER!) ----
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 1.95, -0.2, 0);

      // Muscular-plush felt trouser thigh (4.6m long)
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(1.38, 2.5, 8, 16), pantsMat);
      thigh.position.y = -2.25;
      thigh.castShadow = true;
      thigh.receiveShadow = true;
      hip.add(thigh);

      // Knee joint
      const knee = new THREE.Group();
      knee.position.set(0, -4.6, 0);
      hip.add(knee);

      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(1.22, 12, 10), pantsMat);
      kneeCap.position.set(0, 0, 0.22);
      knee.add(kneeCap);

      // Lower leg: rolled trouser cuff + shaggy Antron fleece ankle/calf (4.6m long)
      const calfUpper = new THREE.Mesh(new THREE.CapsuleGeometry(1.18, 1.5, 8, 14), pantsMat);
      calfUpper.position.y = -1.4;
      calfUpper.castShadow = true;
      knee.add(calfUpper);

      const calfLower = new THREE.Mesh(new THREE.CapsuleGeometry(1.02, 1.8, 8, 14), fleeceMat);
      calfLower.position.y = -3.1;
      calfLower.castShadow = true;
      calfLower.receiveShadow = true;
      knee.add(calfLower);

      // Ankle joint
      const ankle = new THREE.Group();
      ankle.position.set(0, -4.5, 0);
      knee.add(ankle);

      // Oversized stitched plush canvas high-top sneaker (4.4m long — taxi-sized!)
      const footGroup = new THREE.Group();
      footGroup.position.set(0, -0.62, 0.88);

      const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(1.18, 1.85, 8, 14), shoeMat);
      shoeUpper.rotation.x = Math.PI / 2;
      shoeUpper.scale.set(1.05, 1.0, 0.82);
      shoeUpper.position.y = 0.05;
      shoeUpper.castShadow = true;
      shoeUpper.receiveShadow = true;
      footGroup.add(shoeUpper);

      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(1.18, 14, 10), soleMat);
      toeCap.scale.set(1.04, 0.68, 0.92);
      toeCap.position.set(0, -0.05, 1.48);
      toeCap.castShadow = true;
      footGroup.add(toeCap);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.42, 4.3), soleMat);
      sole.position.set(0, -0.52, 0.08);
      sole.castShadow = true;
      sole.receiveShadow = true;
      footGroup.add(sole);

      ankle.add(footGroup);
      return { hip, knee, ankle, footGroup };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    this.leftHip = leftLeg.hip;
    this.leftKnee = leftLeg.knee;
    this.leftAnkle = leftLeg.ankle;
    this.leftFoot = leftLeg.footGroup;

    this.rightHip = rightLeg.hip;
    this.rightKnee = rightLeg.knee;
    this.rightAnkle = rightLeg.ankle;
    this.rightFoot = rightLeg.footGroup;

    this.pelvisPivot.add(this.leftHip, this.rightHip);

    // ---- 3. ARTICULATED SPINE & ATHLETIC BROAD-SHOULDERED CHEST (y = 10.6m -> 19.2m) ----
    this.spinePivot = new THREE.Group();
    this.spinePivot.position.set(0, 1.2, 0);
    this.pelvisPivot.add(this.spinePivot);

    // Tapered athletic plush abdomen / lower ribcage
    const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.85, 3.4, 18), fleeceMat);
    abdomen.scale.set(1.05, 1, 0.85);
    abdomen.position.y = 1.6;
    abdomen.castShadow = true;
    abdomen.receiveShadow = true;
    this.spinePivot.add(abdomen);

    this.chestPivot = new THREE.Group();
    this.chestPivot.position.set(0, 3.2, 0);
    this.spinePivot.add(this.chestPivot);

    // Broad humanoid fuzzy chest & back
    const chestCore = new THREE.Mesh(new THREE.SphereGeometry(3.55, 20, 16), fleeceMat);
    chestCore.scale.set(1.16, 1.02, 0.86);
    chestCore.position.set(0, 1.9, 0.05);
    chestCore.castShadow = true;
    chestCore.receiveShadow = true;
    this.chestPivot.add(chestCore);

    // Broad sculpted shoulder girdle / traps
    const traps = new THREE.Mesh(new THREE.CapsuleGeometry(1.75, 4.4, 8, 14), fleeceMat);
    traps.rotation.z = Math.PI / 2;
    traps.position.set(0, 3.45, -0.05);
    traps.castShadow = true;
    this.chestPivot.add(traps);

    // Tailored open felt brawler vest / jacket panels hugging the ribcage!
    for (const side of [-1, 1]) {
      const vestFront = new THREE.Mesh(new THREE.BoxGeometry(2.1, 6.1, 1.45), vestMat);
      vestFront.position.set(side * 2.1, 0.9, 2.05);
      vestFront.rotation.y = side * 0.28;
      vestFront.castShadow = true;
      this.chestPivot.add(vestFront);

      // Lapel / accent trim stripe
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 0.35), accentMat);
      lapel.position.set(side * 1.15, 1.15, 2.8);
      lapel.rotation.z = -side * 0.1;
      this.chestPivot.add(lapel);
    }
    const vestBack = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.15, 6.2, 16, 1, false, Math.PI * 0.65, Math.PI * 0.7), vestMat);
    vestBack.scale.set(1.15, 1, 0.88);
    vestBack.position.set(0, 0.85, -0.15);
    vestBack.castShadow = true;
    this.chestPivot.add(vestBack);

    // Shaggy Antron fleece tufts poking warmly from chest, neck, & shoulders
    this._addShaggyFurTufts(this.chestPivot, furTuftMat, 140, { rx: 3.7, ry: 2.5, rz: 3.0, cy: 2.1 });

    // Character accessories (bowtie or shaggy collar mane)
    if (this.hasBowtie) {
      const tieGroup = new THREE.Group();
      tieGroup.position.set(0, 4.05, 2.75);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.56, 10, 8), accentMat);
      tieGroup.add(knot);
      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.95, 6), accentMat);
        wing.rotation.z = s * Math.PI / 2;
        wing.scale.set(0.75, 1, 0.42);
        wing.position.x = s * 1.0;
        wing.castShadow = true;
        tieGroup.add(wing);
      }
      this.chestPivot.add(tieGroup);
    }

    if (this.hasCollar) {
      // Shaggy lush magenta fur collar trim along jacket neckline
      const ruffGroup = new THREE.Group();
      ruffGroup.position.set(0, 4.1, 0.1);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85 + (i % 3) * 0.14, 1), accentMat);
        puff.position.set(Math.cos(a) * 2.9, Math.sin(i * 2.0) * 0.22, Math.sin(a) * 2.5);
        puff.castShadow = true;
        ruffGroup.add(puff);
      }
      this.chestPivot.add(ruffGroup);
    }

    // ---- 4. FULL HUMANOID ARTICULATED ARMS + CURLING 4-FINGER FISTS (NO ARM RODS!) ----
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 4.2, 3.4, 0.05);

      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(1.48, 14, 12), fleeceMat);
      deltoid.castShadow = true;
      shoulder.add(deltoid);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(1.06, 2.5, 8, 14), fleeceMat);
      upperArm.position.set(side * 0.15, -2.0, 0);
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(side * 0.2, -3.9, 0);
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.98, 2.4, 8, 14), fleeceMat);
      forearm.position.set(0, -1.8, 0);
      forearm.castShadow = true;
      elbow.add(forearm);

      // Shaggy wrist cuff / cloth wrap
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.02, 0.85, 12), accentMat);
      cuff.position.set(0, -3.15, 0);
      elbow.add(cuff);

      // Soft foam 4-finger anthropomorphic hand (curls into clenched boxing fist!)
      const handPivot = new THREE.Group();
      handPivot.position.set(0, -3.85, 0);
      elbow.add(handPivot);

      const palm = new THREE.Mesh(new THREE.SphereGeometry(1.32, 14, 12), fleeceMat);
      palm.scale.set(1.0, 1.05, 0.72);
      palm.castShadow = true;
      handPivot.add(palm);

      const fingersGroup = new THREE.Group();
      fingersGroup.position.set(0, -0.78, 0.1);
      handPivot.add(fingersGroup);

      for (let f = -1; f <= 1; f++) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.25, 6, 10), fleeceMat);
        finger.position.set(f * 0.68, -0.68, 0.05);
        finger.rotation.z = f * 0.12;
        finger.castShadow = true;
        fingersGroup.add(finger);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.0, 6, 10), fleeceMat);
      thumb.position.set(-side * 1.12, -0.35, 0.42);
      thumb.rotation.z = side * 0.72;
      thumb.rotation.x = -0.35;
      thumb.castShadow = true;
      handPivot.add(thumb);

      return { shoulder, elbow, handPivot, fingersGroup };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.leftShoulder = leftArm.shoulder;
    this.leftElbow = leftArm.elbow;
    this.leftHandPivot = leftArm.handPivot;
    this.leftFingers = leftArm.fingersGroup;

    this.rightShoulder = rightArm.shoulder;
    this.rightElbow = rightArm.elbow;
    this.rightHandPivot = rightArm.handPivot;
    this.rightFingers = rightArm.fingersGroup;

    this.chestPivot.add(this.leftShoulder, this.rightShoulder);

    // ---- 5. EXPRESSIVE ANTHROPOMORPHIC MUPPET HEAD (y = 18.8m -> 24.38m = 80 FT!) ----
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, 4.35, 0.18);
    this.chestPivot.add(this.neckPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 1.6, 14), fleeceMat);
    neck.position.y = 0.4;
    this.neckPivot.add(neck);

    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.95, 0.1);
    this.neckPivot.add(this.headPivot);

    // Lower jaw (split felt mouth + foam tongue)
    this.lowerJaw = new THREE.Group();
    this.lowerJaw.position.set(0, 0.45, -0.25);
    this.headPivot.add(this.lowerJaw);

    const jawOuter = new THREE.Mesh(new THREE.SphereGeometry(2.35, 18, 12, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52), fleeceMat);
    jawOuter.position.set(0, 0.25, 1.38);
    jawOuter.scale.set(1.06, 0.68, 1.24);
    jawOuter.castShadow = true;
    this.lowerJaw.add(jawOuter);

    const lowerMouthPlate = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.05, 0.2, 18), feltMouthMat);
    lowerMouthPlate.position.set(0, 0.2, 1.42);
    lowerMouthPlate.scale.set(1.04, 1, 1.2);
    this.lowerJaw.add(lowerMouthPlate);

    const tongue = new THREE.Mesh(new THREE.SphereGeometry(1.18, 14, 10), tongueMat);
    tongue.position.set(0, 0.36, 1.72);
    tongue.scale.set(1.05, 0.26, 1.35);
    this.lowerJaw.add(tongue);

    // Upper cranium
    this.upperHead = new THREE.Group();
    this.upperHead.position.set(0, 0.85, -0.25);
    this.headPivot.add(this.upperHead);

    const upperMouthPlate = new THREE.Mesh(new THREE.CylinderGeometry(2.18, 2.18, 0.2, 18), feltMouthMat);
    upperMouthPlate.position.set(0, 0.06, 1.45);
    upperMouthPlate.scale.set(1.04, 1, 1.2);
    this.upperHead.add(upperMouthPlate);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(2.52, 20, 16), fleeceMat);
    skull.position.set(0, 1.9, 0.65);
    skull.scale.set(1.02, 1.12, 1.16);
    skull.castShadow = true;
    skull.receiveShadow = true;
    this.upperHead.add(skull);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(1.98, 16, 12), fleeceMat);
    snout.position.set(0, 0.86, 2.25);
    snout.scale.set(1.22, 0.54, 0.92);
    snout.castShadow = true;
    this.upperHead.add(snout);

    // Shaggy plush mop-top hair reaching 24.38m (80 ft)!
    this._addShaggyFurTufts(this.upperHead, furTuftMat, 90, { rx: 2.55, ry: 1.75, rz: 2.45, cy: 3.35 });

    // Bulbous plush Muppet nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.04, 16, 14), noseMat);
    nose.position.set(0, 1.62, 3.4);
    nose.scale.set(0.95, 1.1, 1.15);
    nose.castShadow = true;
    this.upperHead.add(nose);

    // Glossy styrene eyes with live tracking pupils
    this.leftEyeGroup = new THREE.Group();
    this.rightEyeGroup = new THREE.Group();
    this.leftEyeGroup.position.set(-0.98, 2.95, 2.75);
    this.rightEyeGroup.position.set(0.98, 2.95, 2.75);

    const buildEye = (group) => {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 16), eyeWhiteMat);
      ball.castShadow = true;
      group.add(ball);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), pupilMat);
      pupil.scale.set(1, 1, 0.35);
      pupil.position.set(0, 0.04, 0.85);
      group.add(pupil);
      return pupil;
    };

    this.leftPupil = buildEye(this.leftEyeGroup);
    this.rightPupil = buildEye(this.rightEyeGroup);
    this.upperHead.add(this.leftEyeGroup, this.rightEyeGroup);

    // Heavy expressive shaggy brows
    this.leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.72, 6, 10), browMat);
    this.leftBrow.rotation.z = Math.PI / 2 - 0.25;
    this.leftBrow.position.set(-1.04, 3.95, 2.95);
    this.leftBrow.castShadow = true;

    this.rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.72, 6, 10), browMat);
    this.rightBrow.rotation.z = Math.PI / 2 + 0.25;
    this.rightBrow.position.set(1.04, 3.95, 2.95);
    this.rightBrow.castShadow = true;
    this.upperHead.add(this.leftBrow, this.rightBrow);

    if (this.hasEars) {
      for (const s of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.58, 2.0, 6, 10), fleeceMat);
        ear.position.set(s * 2.75, 2.2, 0.55);
        ear.rotation.z = s * 0.92;
        ear.castShadow = true;
        this.upperHead.add(ear);
      }
    } else {
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.85, 8), browMat);
        horn.position.set(s * 1.75, 4.55, 0.8);
        horn.rotation.z = -s * 0.42;
        horn.castShadow = true;
        this.upperHead.add(horn);
      }
    }
  }

  _addShaggyFurTufts(parent, mat, count, bounds) {
    const geo = new THREE.ConeGeometry(0.52, 1.32, 5);
    geo.translate(0, 0.42, 0);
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
      dir.set(nx, ny - 0.32, nz).normalize();
      dummy.quaternion.setFromUnitVectors(up, dir);
      const s = 0.72 + ((i * 37) % 10) * 0.06;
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
      this.materials.fleece.color.setHex(0x8899aa);
      this.materials.fleece.roughness = 0.56;
      this.materials.fleece.sheen = 0.35;
      this.materials.furTuft.color.set(this.primaryColor).multiplyScalar(0.56);
      this.materials.vest.color.set(this.vestColor).multiplyScalar(0.62);
    } else if (profileKey === 'denseKaiju') {
      this.materials.fleece.color.setHex(0xffffff);
      this.materials.fleece.roughness = 0.42;
      this.materials.fleece.sheen = 0.12;
      this.materials.furTuft.color.set(this.primaryColor);
      this.materials.vest.color.set(this.vestColor);
    } else {
      this.materials.fleece.color.setHex(0xffffff);
      this.materials.fleece.roughness = 0.92;
      this.materials.fleece.sheen = 1.0;
      this.materials.furTuft.color.set(this.primaryColor).lerp(new THREE.Color(this.secondaryColor), 0.22);
      this.materials.vest.color.set(this.vestColor);
    }
  }

  setPoseTargets(overrides) {
    Object.assign(this.targetPose, overrides);
  }

  resetCombatStance() {
    this.targetPose = this._makeNeutralPose();
    this.browAnger = 0.65;
  }

  launchBallistic(vx, vy, vz, tumbleVelX = 4.2, tumbleVelZ = 3.0, spinY = 2.8, profileKey = 'authentic') {
    const massFlightScale = profileKey === 'denseKaiju' ? 0.56 : (profileKey === 'waterlogged' ? 0.78 : 1.12);
    this.physicsMode = 'airborne';
    this.vel.set(vx * massFlightScale, vy * massFlightScale, vz * massFlightScale);
    this.tumbleVelX = tumbleVelX * massFlightScale;
    this.tumbleVelZ = tumbleVelZ * massFlightScale;
    this.spinVelY = spinY * massFlightScale;
    this.groundBounceCount = 0;
    this.recoveryTimer = 0;
    this.browAnger = -0.95;
    this.mouthVel += 8.5;
    this.eyeJiggle.vx += (Math.random() - 0.5) * 8;
    this.eyeJiggle.vy += (Math.random() - 0.5) * 8;
  }

  slamFlat(velDown = -26, horizontalX = 0, horizontalZ = 0, rollDir = 1) {
    this.physicsMode = 'airborne';
    this.vel.set(horizontalX, velDown, horizontalZ);
    this.tumbleX = Math.PI * 0.48;
    this.tumbleZ = rollDir * 0.32;
    this.tumbleVelX = 1.6;
    this.tumbleVelZ = rollDir * 2.0;
    this.groundBounceCount = 0;
    this.recoveryTimer = 0;
    this.browAnger = -1.0;
    this.mouthVel += 9.5;
  }

  triggerSquash(amount = 0.32, isFist = null) {
    if (isFist === 'right') {
      this.rightFistSquish = Math.min(0.76, amount);
    } else if (isFist === 'left') {
      this.leftFistSquish = Math.min(0.76, amount);
    } else {
      this.squash.vy -= amount * 7.8;
      this.squash.vx += amount * 5.2;
      this.squash.vz += amount * 5.2;
    }
    this.headWobble.vx += (Math.random() - 0.5) * 9 * amount;
    this.headWobble.vz += (Math.random() - 0.5) * 10 * amount;
    this.eyeJiggle.vx += (Math.random() - 0.5) * 7.0;
    this.eyeJiggle.vy += (Math.random() - 0.5) * 7.0;
    this.mouthVel += 5.0 + amount * 6.5;
  }

  getRightHandWorldPos(out = new THREE.Vector3()) {
    return this.rightHandPivot.getWorldPosition(out);
  }

  getLeftHandWorldPos(out = new THREE.Vector3()) {
    return this.leftHandPivot.getWorldPosition(out);
  }

  getTorsoWorldPos(out = new THREE.Vector3()) {
    return this.chestPivot.getWorldPosition(out);
  }

  getHeadWorldPos(out = new THREE.Vector3()) {
    return this.headPivot.getWorldPosition(out);
  }

  _computeFloorComY() {
    const effAngle = Math.min(Math.PI * 0.5, Math.hypot(this.tumbleX, this.tumbleZ));
    const uprightRadius = 11.8 * Math.abs(Math.cos(effAngle)) + 3.7 * Math.abs(Math.sin(effAngle));
    return uprightRadius * Math.max(0.55, this.squash.y);
  }

  update(dt, time, profileKey, city, onDynamicCollision) {
    const p = MATERIAL_PROFILES[profileKey] || MATERIAL_PROFILES.authentic;
    const soft = p.softSquishFactor;
    this.wallHitCooldown = Math.max(0, this.wallHitCooldown - dt);
    this.breathPhase += dt * 2.6;

    // 1. KINEMATICS & REAL BALLISTIC FLIGHT
    if (this.physicsMode === 'airborne') {
      const gravityEff = profileKey === 'authentic' ? GRAVITY * 1.65 : (profileKey === 'waterlogged' ? GRAVITY * 2.15 : GRAVITY * 2.5);
      const airDrag = profileKey === 'authentic' ? 0.52 : (profileKey === 'waterlogged' ? 0.28 : 0.12);

      this.vel.y -= gravityEff * dt;
      const dragDecay = Math.exp(-airDrag * dt);
      this.vel.x *= dragDecay;
      this.vel.z *= dragDecay;

      this.root.position.x += this.vel.x * dt;
      this.root.position.z += this.vel.z * dt;
      this.comY += this.vel.y * dt;

      this.tumbleX += this.tumbleVelX * dt;
      this.tumbleZ += this.tumbleVelZ * dt;
      this.root.rotation.y += this.spinVelY * dt;

      // Natural human mid-air defensive / braced curl & windmilling arms (NOT puppet rod jerk!)
      this.mouthOpen = 0.72 + Math.sin(time * 14) * 0.14;
      this.setPoseTargets({
        pelvisDrop: 0.5,
        spinePitch: -0.25,
        lHipX: -0.75 + Math.sin(time * 8) * 0.35, lKnee: 1.05,
        rHipX: -0.45 - Math.sin(time * 8) * 0.35, rKnee: 0.95,
        lShoulderX: -2.2 + Math.sin(time * 9) * 0.5, lShoulderZ: 0.78, lElbow: -0.65, lFist: 0.05,
        rShoulderX: -2.2 - Math.sin(time * 9) * 0.5, rShoulderZ: -0.78, rElbow: -0.65, rFist: 0.05,
      });

      // Floating lint wake in golden sunlight
      if (p.shedsLint && this.vel.length() > 7.5) {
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

      // Skyscraper facade collision & elastic plush rebound!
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

            const wallBounce = profileKey === 'authentic' ? 0.56 : (profileKey === 'waterlogged' ? 0.26 : 0.18);
            const vn = this.vel.dot(normal);
            if (vn < 0) this.vel.addScaledVector(normal, -(1 + wallBounce) * vn);
            this.vel.y = Math.max(this.vel.y * 0.55, 2.5);
            this.tumbleVelX *= -0.58;
            this.tumbleVelZ *= -0.58;
            this.wallHitCooldown = 0.45;

            this.triggerSquash(0.66);
            if (onDynamicCollision) {
              onDynamicCollision(this, hitPos, b.targetType, 'torso', impactSpeed, normal.clone().negate(), 'WALL_SLAM');
            }
            break;
          }
        }
      }

      if (Math.abs(this.root.position.x) > 25) {
        this.root.position.x = Math.sign(this.root.position.x) * 25;
        this.vel.x *= -0.5;
      }
      if (Math.abs(this.root.position.z) > 25) {
        this.root.position.z = Math.sign(this.root.position.z) * 25;
        this.vel.z *= -0.5;
      }

      // Ground / Taxi landing & plush cushion bounce
      const floorY = this._computeFloorComY();
      if (this.comY <= floorY) {
        this.comY = floorY;
        const impactSpeed = Math.abs(this.vel.y);
        const groundRestitution = profileKey === 'authentic' ? 0.46 : (profileKey === 'waterlogged' ? 0.18 : 0.10);

        if (impactSpeed > 4.2) {
          this.groundBounceCount++;
          this.triggerSquash(Math.min(0.64, 0.25 + impactSpeed * 0.024));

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
              onDynamicCollision(this, new THREE.Vector3(nearPole.x, 4.0, nearPole.z), 'lamppost', 'knee', Math.max(9.5, impactSpeed * 0.72), this.vel.clone().normalize(), 'POLE_CLIP');
            }
          }

          if (impactSpeed * groundRestitution > 3.5 && this.groundBounceCount <= 2) {
            this.vel.y = impactSpeed * groundRestitution;
            this.vel.x *= 0.68;
            this.vel.z *= 0.68;
            this.tumbleVelX *= 0.55;
            this.tumbleVelZ *= 0.55;
            this.spinVelY *= 0.5;
          } else {
            this.vel.set(this.vel.x * 0.32, 0, this.vel.z * 0.32);
            this.physicsMode = 'tumbled';
            this.recoveryTimer = 0.38;
          }
        } else {
          this.vel.y = 0;
          this.physicsMode = 'tumbled';
          this.recoveryTimer = 0.28;
        }
      }
    } else if (this.physicsMode === 'tumbled') {
      this.vel.multiplyScalar(Math.exp(-7.0 * dt));
      this.root.position.x = THREE.MathUtils.clamp(this.root.position.x + this.vel.x * dt, -20, 20);
      this.root.position.z = THREE.MathUtils.clamp(this.root.position.z + this.vel.z * dt, -20, 20);
      this.tumbleX = Math.atan2(Math.sin(this.tumbleX), Math.cos(this.tumbleX));
      this.tumbleZ = Math.atan2(Math.sin(this.tumbleZ), Math.cos(this.tumbleZ));

      this.recoveryTimer -= dt;
      if (this.recoveryTimer <= 0) {
        this.physicsMode = 'gettingUp';
        this.getUpProgress = 0;
      }
      this.comY = this._computeFloorComY();
    } else if (this.physicsMode === 'gettingUp') {
      // HEROIC ATHLETIC KNEEL-AND-PUSH-UP RECOVERY!
      this.getUpProgress = Math.min(1, this.getUpProgress + dt * 2.1);
      const u = this.getUpProgress;
      this.tumbleX *= Math.exp(-8.5 * dt);
      this.tumbleZ *= Math.exp(-8.5 * dt);
      this.tumbleVelX = 0;
      this.tumbleVelZ = 0;
      this.spinVelY = 0;

      // Superhero three-point kneel -> driving up into boxer stance!
      const kneel = Math.sin(u * Math.PI);
      this.setPoseTargets({
        pelvisDrop: 0.42 + kneel * 2.8,
        spinePitch: 0.1 + kneel * 0.55,
        lHipX: -0.35 - kneel * 0.95, lKnee: 0.65 + kneel * 1.15, lAnkle: -0.3 - kneel * 0.25,
        rHipX: -0.25 + kneel * 0.35, rKnee: 0.55 + kneel * 1.1, rAnkle: -0.25,
        rShoulderX: -1.1 + kneel * 0.45, rShoulderZ: -0.35, rElbow: -1.4 + kneel * 1.0, rFist: 0.5,
        lShoulderX: -1.0, lShoulderZ: 0.4, lElbow: -1.3, lFist: 0.8,
      });

      this.comY = this._computeFloorComY();
      if (u >= 1) {
        this.tumbleX = 0;
        this.tumbleZ = 0;
        this.physicsMode = 'grounded';
        this.browAnger = 0.85;
        this.resetCombatStance();
      }
    } else if (this.physicsMode === 'grappled') {
      // Struggling athletically while hoisted overhead!
      this.mouthOpen = 0.78 + Math.sin(time * 16) * 0.14;
      this.browAnger = -0.95;
      this.setPoseTargets({
        spinePitch: -0.2,
        lHipX: -0.6 + Math.sin(time * 11) * 0.55, lKnee: 1.05,
        rHipX: -0.6 - Math.sin(time * 11) * 0.55, rKnee: 1.05,
        lShoulderX: -2.0 + Math.sin(time * 10) * 0.45, lShoulderZ: 0.7, lElbow: -0.9, lFist: 0.2,
        rShoulderX: -2.0 - Math.sin(time * 10) * 0.45, rShoulderZ: -0.7, rElbow: -0.9, rFist: 0.2,
      });
    } else {
      // ---- GROUNDED HUMAN-LIKE ATHLETIC MOVEMENT & STANCE ----
      const toTarget = new THREE.Vector3().subVectors(this.targetPos, this.root.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      const maxSpeed = profileKey === 'waterlogged' ? 8.8 : 13.5;

      if (dist > 0.4) {
        toTarget.normalize();
        const desiredSpeed = Math.min(maxSpeed, dist * 3.8);
        this.vel.x += (toTarget.x * desiredSpeed - this.vel.x) * Math.min(1, dt * 8.0);
        this.vel.z += (toTarget.z * desiredSpeed - this.vel.z) * Math.min(1, dt * 8.0);
      } else {
        this.vel.x *= Math.exp(-9.0 * dt);
        this.vel.z *= Math.exp(-9.0 * dt);
      }

      this.root.position.x = THREE.MathUtils.clamp(this.root.position.x + this.vel.x * dt, -18.5, 18.5);
      this.root.position.z = THREE.MathUtils.clamp(this.root.position.z + this.vel.z * dt, -18.5, 18.5);

      let diff = this.facingAngle - this.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.root.rotation.y += diff * Math.min(1, dt * 8.5);

      this.tumbleX *= Math.exp(-10 * dt);
      this.tumbleZ *= Math.exp(-10 * dt);

      const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
      const speedRatio = Math.min(1, horizSpeed / 9.5);
      this.runPhase += dt * (4.5 + horizSpeed * 0.72);

      // Blend human athletic running stride cleanly on top of fighting stance!
      const stride = Math.sin(this.runPhase);
      const bounce = Math.abs(Math.cos(this.runPhase)) * 0.85 * speedRatio;
      const idleSway = Math.sin(this.breathPhase) * (1 - speedRatio);

      this.comY = this._computeFloorComY() + bounce;

      if (speedRatio > 0.18) {
        // Real human sprint biomechanics: high knee drive, trailing heel kick, counter-rotating spine!
        const lSwing = stride * 0.85 * speedRatio;
        const rSwing = -stride * 0.85 * speedRatio;
        const lKneeLift = (0.35 + Math.max(0, -stride) * 1.15 + Math.max(0, stride) * 0.35) * speedRatio;
        const rKneeLift = (0.35 + Math.max(0, stride) * 1.15 + Math.max(0, -stride) * 0.35) * speedRatio;

        this.targetPose.lHipX = -0.25 + lSwing;
        this.targetPose.rHipX = -0.25 + rSwing;
        this.targetPose.lKnee = Math.max(0.28, lKneeLift);
        this.targetPose.rKnee = Math.max(0.28, rKneeLift);
        this.targetPose.lAnkle = -lKneeLift * 0.32;
        this.targetPose.rAnkle = -rKneeLift * 0.32;
        this.targetPose.spineTwist = -stride * 0.24 * speedRatio;
        this.targetPose.spinePitch = Math.max(this.targetPose.spinePitch, 0.26 * speedRatio);
        this.targetPose.pelvisDrop = 0.55 * speedRatio;
      } else {
        // Alive breathing boxer weight-shift when squared up!
        this.targetPose.pelvisDrop = Math.max(this.targetPose.pelvisDrop, 0.42 + idleSway * 0.08);
        this.targetPose.spineRoll = idleSway * 0.045;
      }
    }

    // 2. SMOOTH BIOMECHANICAL JOINT INTERPOLATION
    const kPose = Math.min(1, dt * 13.5);
    for (const key of Object.keys(this.curPose)) {
      this.curPose[key] += (this.targetPose[key] - this.curPose[key]) * kPose;
    }

    // Apply articulated human pose!
    const cp = this.curPose;
    const breathLift = Math.sin(this.breathPhase) * 0.035;

    this.pelvisPivot.position.y = 10.6 - cp.pelvisDrop;
    this.pelvisPivot.rotation.y = cp.pelvisYaw;

    this.spinePivot.rotation.set(cp.spinePitch * 0.55, cp.spineTwist * 0.55, cp.spineRoll * 0.5);
    this.chestPivot.rotation.set(cp.spinePitch * 0.45 - breathLift, cp.spineTwist * 0.45, cp.spineRoll * 0.5);

    this.leftHip.rotation.set(cp.lHipX, 0, cp.lHipZ);
    this.leftKnee.rotation.x = cp.lKnee;
    this.leftAnkle.rotation.x = cp.lAnkle;

    this.rightHip.rotation.set(cp.rHipX, 0, cp.rHipZ);
    this.rightKnee.rotation.x = cp.rKnee;
    this.rightAnkle.rotation.x = cp.rAnkle;

    this.leftShoulder.rotation.set(cp.lShoulderX, 0, cp.lShoulderZ);
    this.leftElbow.rotation.x = cp.lElbow;
    this.leftFingers.rotation.x = -cp.lFist * 1.45; // Curls cleanly into boxing fist!

    this.rightShoulder.rotation.set(cp.rShoulderX, 0, cp.rShoulderZ);
    this.rightElbow.rotation.x = cp.rElbow;
    this.rightFingers.rotation.x = -cp.rFist * 1.45;

    // 3. SOFT-BODY POLYFOAM SQUASH & FACIAL EXPRESSION
    const kSquash = profileKey === 'denseKaiju' ? 95 : 38;
    const cSquash = profileKey === 'denseKaiju' ? 14 : 4.6;
    const restY = profileKey === 'waterlogged' ? 0.92 : 1.0;
    const restXZ = profileKey === 'waterlogged' ? 1.04 : 1.0;

    this.squash.vy += (-kSquash * (this.squash.y - restY) - cSquash * this.squash.vy) * dt;
    this.squash.vx += (-kSquash * (this.squash.x - restXZ) - cSquash * this.squash.vx) * dt;
    this.squash.vz += (-kSquash * (this.squash.z - restXZ) - cSquash * this.squash.vz) * dt;

    this.squash.y = THREE.MathUtils.clamp(this.squash.y + this.squash.vy * dt, 0.54, 1.38);
    this.squash.x = THREE.MathUtils.clamp(this.squash.x + this.squash.vx * dt, 0.70, 1.44);
    this.squash.z = THREE.MathUtils.clamp(this.squash.z + this.squash.vz * dt, 0.70, 1.44);

    this.tumblePivot.position.y = this.comY;
    this.tumblePivot.rotation.set(this.tumbleX, 0, this.tumbleZ);
    this.bodySquashGroup.scale.set(this.squash.x, this.squash.y, this.squash.z);

    // Fist foam compression springs back softly
    this.rightFistSquish *= Math.exp(-6.0 * dt);
    this.leftFistSquish *= Math.exp(-6.0 * dt);
    const rs = this.rightFistSquish * soft;
    const ls = this.leftFistSquish * soft;
    this.rightHandPivot.scale.set(1 + rs * 0.72, 1 - rs * 0.8, 1 + rs * 0.72);
    this.leftHandPivot.scale.set(1 + ls * 0.72, 1 - ls * 0.8, 1 + ls * 0.72);

    // Autonomous human-like head & eye tracking toward opponent/target!
    const headPos = this.getHeadWorldPos(new THREE.Vector3());
    const toLook = new THREE.Vector3().subVectors(this.lookTarget, headPos);
    const localYaw = Math.atan2(toLook.x, toLook.z) - this.root.rotation.y - cp.spineTwist;
    const wrappedYaw = Math.atan2(Math.sin(localYaw), Math.cos(localYaw));
    const targetNeckYaw = THREE.MathUtils.clamp(wrappedYaw, -0.68, 0.68);
    const targetNeckPitch = THREE.MathUtils.clamp(-Math.atan2(toLook.y, Math.hypot(toLook.x, toLook.z)), -0.4, 0.35);

    this.neckPivot.rotation.y += (targetNeckYaw - this.neckPivot.rotation.y) * Math.min(1, dt * 8.0);
    this.neckPivot.rotation.x += (targetNeckPitch - this.neckPivot.rotation.x) * Math.min(1, dt * 8.0);

    // Subtle secondary foam head inertia & mouth articulation
    this.headWobble.vx += (-28 * this.headWobble.x - 4.4 * this.headWobble.vx) * dt;
    this.headWobble.vz += (-28 * this.headWobble.z - 4.4 * this.headWobble.vz) * dt;
    this.headWobble.x = THREE.MathUtils.clamp(this.headWobble.x + this.headWobble.vx * dt, -0.35, 0.35);
    this.headWobble.z = THREE.MathUtils.clamp(this.headWobble.z + this.headWobble.vz * dt, -0.35, 0.35);

    this.mouthVel += (-42 * (this.mouthOpen - 0.12) - 5.6 * this.mouthVel) * dt;
    this.mouthOpen = THREE.MathUtils.clamp(this.mouthOpen + this.mouthVel * dt, 0.03, 0.96);
    this.upperHead.rotation.x = -this.mouthOpen * 0.32 + this.headWobble.x;
    this.lowerJaw.rotation.x = this.mouthOpen * 0.56;
    this.headPivot.rotation.z = this.headWobble.z;

    // Eye tracking + impact jiggle
    this.eyeJiggle.vx += (-54 * this.eyeJiggle.x - 5.2 * this.eyeJiggle.vx) * dt;
    this.eyeJiggle.vy += (-54 * this.eyeJiggle.y - 5.2 * this.eyeJiggle.vy) * dt;
    this.eyeJiggle.x = THREE.MathUtils.clamp(this.eyeJiggle.x + this.eyeJiggle.vx * dt, -0.24, 0.24);
    this.eyeJiggle.y = THREE.MathUtils.clamp(this.eyeJiggle.y + this.eyeJiggle.vy * dt, -0.24, 0.24);

    const eyeTrackX = THREE.MathUtils.clamp(wrappedYaw * 0.22, -0.22, 0.22);
    const eyeTrackY = THREE.MathUtils.clamp(-targetNeckPitch * 0.22, -0.18, 0.18);
    this.leftPupil.position.x = 0.08 + eyeTrackX + this.eyeJiggle.x;
    this.leftPupil.position.y = 0.04 + eyeTrackY + this.eyeJiggle.y;
    this.rightPupil.position.x = -0.08 + eyeTrackX + this.eyeJiggle.x * 0.9;
    this.rightPupil.position.y = 0.04 + eyeTrackY + this.eyeJiggle.y * 0.9;

    this.leftBrow.rotation.z = Math.PI / 2 - 0.36 * this.browAnger;
    this.rightBrow.rotation.z = Math.PI / 2 + 0.36 * this.browAnger;
    this.leftBrow.position.y = 3.98 - this.browAnger * 0.22;
    this.rightBrow.position.y = 3.98 - this.browAnger * 0.22;

    // Track world hand velocities for air wakes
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
 * Athletic, cinematic kaiju-brawl director!
 * Coordinates human-like boxing combos, rugby spear tackles, wrestling overhead throws
 * into skyscrapers, sky-high suplex body slams, flying dropkicks, and jump stomps —
 * while keeping EVERY impact governed strictly by real Muppet material physics.
 */
export class MuppetBattleDirector {
  constructor(scene, city, onImpactCallback) {
    this.scene = scene;
    this.city = city;
    this.onImpact = onImpactCallback;
    this.profileKey = 'authentic';

    this.barnaby = new MuppetPuppet(scene, {
      id: 'barnaby',
      name: 'Barnaby (80ft Orange Titan)',
      primaryColor: '#eb6521',
      secondaryColor: '#bf3e0f',
      noseColor: '#7a2c8a',
      accentColor: '#19a89d',
      browColor: '#4c1d6b',
      vestColor: '#25354a',
      pantsColor: '#28303b',
      shoeColor: '#c93b2b',
      startX: -10.5,
      startZ: -4.5,
      startRot: Math.PI * 0.42,
      hasBowtie: true,
      hasCollar: false,
      hasEars: false,
    });

    this.growlda = new MuppetPuppet(scene, {
      id: 'growlda',
      name: 'Growlda (80ft Teal Titan)',
      primaryColor: '#1ca687',
      secondaryColor: '#0e6e5c',
      noseColor: '#f2c12e',
      accentColor: '#eb3b8b',
      browColor: '#c42170',
      vestColor: '#591e40',
      pantsColor: '#242933',
      shoeColor: '#2c6eb5',
      startX: 10.5,
      startZ: 4.5,
      startRot: -Math.PI * 0.58,
      hasBowtie: false,
      hasCollar: true,
      hasEars: true,
    });

    this.puppets = [this.barnaby, this.growlda];
    this.currentAction = null;
    this.actionTimer = 0;
    this.phaseFlags = {};
    this.cycleIndex = 0;
    this.attackerToggle = 0;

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

  _prepPuppet(p) {
    if (p.physicsMode === 'grappled') {
      p.physicsMode = 'grounded';
      p.tumbleX = 0;
      p.tumbleZ = 0;
    }
    p.resetCombatStance();
  }

  startAction(type) {
    this.attackerToggle = (this.attackerToggle + 1) % 2;
    const attacker = this.attackerToggle === 0 ? this.barnaby : this.growlda;
    const victim = attacker === this.barnaby ? this.growlda : this.barnaby;

    this.currentAction = { type, attacker, victim };
    this.actionTimer = 0;
    this.phaseFlags = {};

    this._prepPuppet(this.barnaby);
    this._prepPuppet(this.growlda);

    if (type === 'SPEAR_TACKLE') {
      attacker.targetPos.set(-13.5, 0, -9.5);
      victim.targetPos.set(3.5, 0, 2.5);
      this.currentAction.duration = 4.4;
    } else if (type === 'OVERHEAD_HURL') {
      attacker.targetPos.set(-2.5, 0, 1.5);
      victim.targetPos.set(2.5, 0, -1.5);
      const corners = [
        new THREE.Vector3(-22.5, 16, -22.5),
        new THREE.Vector3(22.5, 15, -22.5),
        new THREE.Vector3(-22.5, 16, 22.5),
        new THREE.Vector3(22.5, 14, 22.5),
      ];
      this.currentAction.throwTarget = corners[this.cycleIndex % corners.length];
      this.currentAction.duration = 4.8;
    } else if (type === 'SUPLEX_BODY_SLAM') {
      attacker.targetPos.set(-2.2, 0, 3.2);
      victim.targetPos.set(1.8, 0, 5.2);
      this.currentAction.duration = 4.6;
    } else if (type === 'MEGA_UPPERCUT') {
      attacker.targetPos.set(-3.2, 0, 0.5);
      victim.targetPos.set(3.2, 0, -0.5);
      this.currentAction.duration = 4.6;
    } else if (type === 'FLYING_DROPKICK') {
      attacker.targetPos.set(-11.5, 0, -10.5);
      victim.targetPos.set(5.5, 0, 5.5);
      this.currentAction.duration = 4.4;
    } else if (type === 'TAXI_STOMP') {
      attacker.targetPos.set(-4.2, 0, 7.5);
      victim.targetPos.set(9.0, 0, -4.5);
      this.currentAction.duration = 4.0;
    } else if (type === 'BUILDING_HAYMAKER') {
      attacker.targetPos.set(-14.8, 0, -14.8);
      victim.targetPos.set(6.5, 0, 5.5);
      this.currentAction.targetCorner = new THREE.Vector3(-22.4, 15.5, -22.4);
      this.currentAction.duration = 3.9;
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

  /** Provide cinematic camera focal point (tracks active fight/flying titan!) */
  getActionFocusPoint(out = new THREE.Vector3()) {
    const a = this.barnaby;
    const b = this.growlda;
    // Favor an airborne flying titan so the camera dramatically tracks mid-air throws!
    if (a.physicsMode === 'airborne' && b.physicsMode !== 'airborne') {
      return out.set(a.root.position.x * 0.65 + b.root.position.x * 0.35, Math.max(10, a.comY * 0.85), a.root.position.z * 0.65 + b.root.position.z * 0.35);
    }
    if (b.physicsMode === 'airborne' && a.physicsMode !== 'airborne') {
      return out.set(b.root.position.x * 0.65 + a.root.position.x * 0.35, Math.max(10, b.comY * 0.85), b.root.position.z * 0.65 + a.root.position.z * 0.35);
    }
    return out.set(
      (a.root.position.x + b.root.position.x) * 0.5,
      Math.max(10.5, (a.comY + b.comY) * 0.52),
      (a.root.position.z + b.root.position.z) * 0.5
    );
  }

  update(dt, time) {
    this.actionTimer += dt;
    const t = this.actionTimer;
    const act = this.currentAction;
    const { attacker, victim } = act;

    // Live human eye-lock on each other!
    attacker.lookTarget.copy(victim.getHeadWorldPos());
    victim.lookTarget.copy(attacker.getHeadWorldPos());

    const aToV = Math.atan2(
      victim.root.position.x - attacker.root.position.x,
      victim.root.position.z - attacker.root.position.z
    );
    if (attacker.physicsMode === 'grounded') attacker.facingAngle = aToV;
    if (victim.physicsMode === 'grounded') victim.facingAngle = aToV + Math.PI;

    // ---- 1. ATHLETIC RUGBY/FOOTBALL SPEAR TACKLE! ----
    if (act.type === 'SPEAR_TACKLE') {
      if (t < 0.9) {
        attacker.targetPos.copy(victim.root.position);
        attacker.setPoseTargets({
          spinePitch: 0.48,
          lShoulderX: -1.1, lShoulderZ: 0.45, lElbow: -1.2, lFist: 0.9,
          rShoulderX: -1.1, rShoulderZ: -0.45, rElbow: -1.2, rFist: 0.9,
        });
        attacker.mouthOpen = 0.72;
        // Victim plants defensive guard bracing for impact!
        victim.setPoseTargets({
          pelvisDrop: 0.95, spinePitch: 0.2,
          lShoulderX: -1.45, lShoulderZ: 0.25, lElbow: -1.5, lFist: 1.0,
          rShoulderX: -1.45, rShoulderZ: -0.25, rElbow: -1.5, rFist: 1.0,
        });
      } else if (!this.phaseFlags.leaped && t >= 0.9) {
        this.phaseFlags.leaped = true;
        const dir = new THREE.Vector3().subVectors(victim.root.position, attacker.root.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) dir.set(1, 0, 1);
        dir.normalize();
        this.currentAction.tackleDir = dir;

        // Powerful horizontal athletic dive tackle!
        attacker.launchBallistic(dir.x * 26.5, 9.2, dir.z * 26.5, 1.4, 0.2, 0, this.profileKey);
        attacker.tumbleX = 1.25;
        attacker.setPoseTargets({
          lShoulderX: -2.2, lShoulderZ: 0.4, lElbow: -0.45, lFist: 0.2,
          rShoulderX: -2.2, rShoulderZ: -0.4, rElbow: -0.45, rFist: 0.2,
        });
        if (this.onImpact) {
          this.onImpact({ puppet: attacker, worldPos: attacker.getTorsoWorldPos(), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      }

      const distXZ = Math.hypot(
        attacker.root.position.x - victim.root.position.x,
        attacker.root.position.z - victim.root.position.z
      );
      if (this.phaseFlags.leaped && !this.phaseFlags.hit && (distXZ < 7.2 || t > 1.4)) {
        this.phaseFlags.hit = true;
        const dir = this.currentAction.tackleDir || new THREE.Vector3(0.7, 0, 0.7);
        const midPos = new THREE.Vector3().addVectors(attacker.root.position, victim.root.position).multiplyScalar(0.5);
        midPos.y = 12.2;

        this._emitImpact(attacker, midPos, 'muppet', 'torso', 19.5, dir, 'TACKLE_HIT');
        attacker.triggerSquash(0.52);
        victim.triggerSquash(0.66);
        this.city.spawnLintBurst(midPos, new THREE.Color(victim.primaryColor).getHex(), 28);

        victim.launchBallistic(dir.x * 30, 15.5, dir.z * 30, 5.8, 4.4, 4.8, this.profileKey);
        attacker.vel.set(dir.x * 8.5, 6.2, dir.z * 8.5);
        attacker.tumbleVelX = 3.8;
      }
    }

    // ---- 2. ATHLETIC SQUAT-LIFT & OVERHEAD WRESTLING THROW INTO SKYSCRAPER! ----
    else if (act.type === 'OVERHEAD_HURL') {
      if (t < 0.9) {
        const mid = new THREE.Vector3().addVectors(attacker.root.position, victim.root.position).multiplyScalar(0.5);
        attacker.targetPos.set(mid.x - 1.5, 0, mid.z);
        victim.targetPos.set(mid.x + 1.5, 0, mid.z);
        // Deep wrestling clinch squat!
        attacker.setPoseTargets({
          pelvisDrop: 1.55, spinePitch: 0.42,
          lHipX: -0.75, lKnee: 1.35, rHipX: -0.75, rKnee: 1.35,
          lShoulderX: -1.45, lShoulderZ: 0.35, lElbow: -0.8, lFist: 0.4,
          rShoulderX: -1.45, rShoulderZ: -0.35, rElbow: -0.8, rFist: 0.4,
        });
      } else if (t < 1.9) {
        if (!this.phaseFlags.grabbed) {
          this.phaseFlags.grabbed = true;
          victim.physicsMode = 'grappled';
          attacker.triggerSquash(0.26);
          if (this.onImpact) {
            this.onImpact({ puppet: victim, worldPos: victim.getTorsoWorldPos(), result: null, eventTag: 'GRAPPLE_LIFT' });
          }
        }
        const lift = Math.min(1, (t - 0.9) / 0.6);
        const throwCorner = act.throwTarget;
        attacker.facingAngle = Math.atan2(
          throwCorner.x - attacker.root.position.x,
          throwCorner.z - attacker.root.position.z
        );
        attacker.lookTarget.copy(throwCorner);

        // Drive upward from deep squat into full overhead press!
        attacker.setPoseTargets({
          pelvisDrop: THREE.MathUtils.lerp(1.6, 0.2, lift),
          spinePitch: THREE.MathUtils.lerp(0.35, -0.22, lift),
          spineTwist: lift > 0.7 ? -0.45 : 0, // Coil right before throwing!
          lHipX: THREE.MathUtils.lerp(-0.8, -0.2, lift), lKnee: THREE.MathUtils.lerp(1.4, 0.35, lift),
          rHipX: THREE.MathUtils.lerp(-0.8, -0.15, lift), rKnee: THREE.MathUtils.lerp(1.4, 0.3, lift),
          lShoulderX: THREE.MathUtils.lerp(-1.4, -2.95, lift), lShoulderZ: 0.2, lElbow: THREE.MathUtils.lerp(-0.9, -0.18, lift), lFist: 0.75,
          rShoulderX: THREE.MathUtils.lerp(-1.4, -2.95, lift), rShoulderZ: -0.2, rElbow: THREE.MathUtils.lerp(-0.9, -0.18, lift), rFist: 0.75,
        });
        attacker.mouthOpen = 0.65;

        const fwdX = Math.sin(attacker.root.rotation.y);
        const fwdZ = Math.cos(attacker.root.rotation.y);
        victim.root.position.set(
          attacker.root.position.x + fwdX * 1.1,
          0,
          attacker.root.position.z + fwdZ * 1.1
        );
        victim.comY = THREE.MathUtils.lerp(13.2, 26.8, lift);
        victim.tumbleX = Math.PI * 0.52;
        victim.tumbleZ = Math.sin(time * 14) * 0.16;
        victim.root.rotation.y = attacker.root.rotation.y + Math.PI * 0.5;
      } else if (!this.phaseFlags.thrown) {
        this.phaseFlags.thrown = true;
        const throwCorner = act.throwTarget;
        const dir = new THREE.Vector3(
          throwCorner.x - attacker.root.position.x,
          0,
          throwCorner.z - attacker.root.position.z
        ).normalize();

        // Full athletic throwing follow-through!
        attacker.setPoseTargets({
          pelvisDrop: 0.85, spinePitch: 0.52, spineTwist: 0.55,
          lShoulderX: -0.95, rShoulderX: -0.95, lElbow: -0.25, rElbow: -0.25, lFist: 0.1, rFist: 0.1,
        });
        attacker.triggerSquash(0.30);

        victim.launchBallistic(dir.x * 34, 13.5, dir.z * 34, 7.2, 4.8, 5.5, this.profileKey);
        this.city.spawnLintBurst(
          new THREE.Vector3(attacker.root.position.x, 24, attacker.root.position.z),
          new THREE.Color(victim.primaryColor).getHex(),
          18
        );
        if (this.onImpact) {
          this.onImpact({ puppet: victim, worldPos: new THREE.Vector3(victim.root.position.x, victim.comY, victim.root.position.z), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      } else {
        // Confident chest-out fighter stance watching rival bounce off the skyscraper!
        attacker.setPoseTargets({
          pelvisDrop: 0.35, spinePitch: -0.08, spineTwist: 0,
          lShoulderX: -0.9, lShoulderZ: 0.4, lElbow: -1.45, lFist: 1.0,
          rShoulderX: -0.9, rShoulderZ: -0.4, rElbow: -1.45, rFist: 1.0,
        });
      }
    }

    // ---- 3. HIGH-FLYING SUPLEX / POWERBOMB BODY SLAM! ----
    else if (act.type === 'SUPLEX_BODY_SLAM') {
      if (t < 0.85) {
        attacker.targetPos.set(-1.5, 0, 5.0);
        victim.targetPos.set(1.5, 0, 5.8);
        attacker.setPoseTargets({
          pelvisDrop: 1.65, spinePitch: 0.38,
          lHipX: -0.85, lKnee: 1.45, rHipX: -0.85, rKnee: 1.45,
          lShoulderX: -1.5, rShoulderX: -1.5, lElbow: -1.0, rElbow: -1.0,
        });
      } else if (t < 1.85) {
        if (!this.phaseFlags.grabbed) {
          this.phaseFlags.grabbed = true;
          victim.physicsMode = 'grappled';
        }
        const u = (t - 0.85) / 1.0;
        const arcY = Math.sin(u * Math.PI) * 16.5;
        const slamX = THREE.MathUtils.lerp(0, -4.0, u);
        const slamZ = THREE.MathUtils.lerp(5.2, 7.2, u);

        attacker.root.position.set(slamX, 0, slamZ);
        attacker.comY = 11.8 + arcY;
        attacker.tumbleX = -u * Math.PI * 0.38;
        attacker.setPoseTargets({
          spinePitch: -0.25, lHipX: -0.65, lKnee: 1.15, rHipX: -0.65, rKnee: 1.15,
          lShoulderX: -2.2, rShoulderX: -2.2, lElbow: -0.8, rElbow: -0.8,
        });

        victim.root.position.set(slamX + 1.4, 0, slamZ + 1.0);
        victim.comY = 13.8 + arcY * 1.12;
        victim.tumbleX = Math.PI * 0.55 + u * 2.1;
        victim.tumbleZ = Math.PI * 0.25;
      } else if (!this.phaseFlags.slammed) {
        this.phaseFlags.slammed = true;
        victim.slamFlat(-28, 4.5, 3.5, 1);
        attacker.launchBallistic(-7.5, 10.2, -5.5, -1.8, 0.8, 0, this.profileKey);
        attacker.triggerSquash(0.42);
        if (this.onImpact) {
          this.onImpact({ puppet: victim, worldPos: new THREE.Vector3(victim.root.position.x, victim.comY, victim.root.position.z), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      }
    }

    // ---- 4. BOXING JAB-CROSS COMBO INTO SKY-LAUNCHING UPPERCUT! ----
    else if (act.type === 'MEGA_UPPERCUT') {
      if (t < 0.72) {
        // Sharp left jab stepping in!
        attacker.targetPos.set(-3.2, 0, 0.5);
        victim.targetPos.set(3.2, 0, -0.5);
        attacker.setPoseTargets({
          pelvisDrop: 0.65, spinePitch: 0.18, spineTwist: -0.58,
          lShoulderX: -1.6, lShoulderZ: 0.1, lElbow: -0.15, lFist: 1.0,
          rShoulderX: -1.1, rShoulderZ: -0.25, rElbow: -1.65, rFist: 1.0,
        });
        if (!this.phaseFlags.jab && t > 0.52) {
          this.phaseFlags.jab = true;
          const hit = victim.getHeadWorldPos();
          this._emitImpact(attacker, hit, 'muppet', 'fist', 13.2, new THREE.Vector3(1, 0, 0));
          attacker.triggerSquash(0.45, 'left');
          victim.triggerSquash(0.32);
          victim.setPoseTargets({ spinePitch: -0.28, spineTwist: -0.35 });
        }
      } else if (t < 1.35) {
        // Deep boxer bob-and-weave coil for the MEGA UPPERCUT!
        attacker.setPoseTargets({
          pelvisDrop: 1.85, spinePitch: 0.35, spineTwist: -0.92,
          lHipX: -0.85, lKnee: 1.48, rHipX: -0.75, rKnee: 1.38,
          rShoulderX: 0.45, rShoulderZ: -0.35, rElbow: -1.45, rFist: 1.0,
          lShoulderX: -1.25, lElbow: -1.6, lFist: 1.0,
        });
        victim.resetCombatStance();
      } else if (!this.phaseFlags.uppercut) {
        // EXPLOSIVE RISING UPPERCUT — FULL HIP & SHOULDER EXTENSION!
        this.phaseFlags.uppercut = true;
        attacker.setPoseTargets({
          pelvisDrop: 0.15, spinePitch: -0.26, spineTwist: 0.92,
          lHipX: -0.15, lKnee: 0.25, rHipX: -0.15, rKnee: 0.25,
          rShoulderX: -2.95, rShoulderZ: -0.15, rElbow: -0.35, rFist: 1.0,
          lShoulderX: -0.65, lElbow: -1.5,
        });
        attacker.triggerSquash(0.54, 'right');

        const hitPos = victim.getTorsoWorldPos();
        const dir = new THREE.Vector3().subVectors(victim.root.position, attacker.root.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
        dir.normalize();

        this._emitImpact(attacker, hitPos, 'muppet', 'fist', 21.5, dir, 'UPPERCUT_LAUNCH');
        victim.triggerSquash(0.65);
        this.city.spawnLintBurst(hitPos, new THREE.Color(victim.primaryColor).getHex(), 32);

        victim.launchBallistic(dir.x * 24, 24.5, dir.z * 24, -8.2, 4.0, 6.5, this.profileKey);
        if (this.onImpact) {
          this.onImpact({ puppet: victim, worldPos: hitPos, result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      } else if (t > 2.2) {
        attacker.resetCombatStance();
      }
    }

    // ---- 5. ATHLETIC FLYING DOUBLE-FOOT DROPKICK! ----
    else if (act.type === 'FLYING_DROPKICK') {
      if (t < 0.8) {
        attacker.targetPos.copy(victim.root.position);
        attacker.mouthOpen = 0.72;
      } else if (!this.phaseFlags.kicked) {
        this.phaseFlags.kicked = true;
        const dir = new THREE.Vector3().subVectors(victim.root.position, attacker.root.position);
        dir.y = 0;
        if (dir.lengthSq() < 0.01) dir.set(0.7, 0, 0.7);
        dir.normalize();
        this.currentAction.kickDir = dir;

        attacker.launchBallistic(dir.x * 25.5, 11.5, dir.z * 25.5, -2.2, 0.4, 0, this.profileKey);
        attacker.tumbleX = -1.35;
        attacker.setPoseTargets({
          lHipX: -0.55, lKnee: 0.15, rHipX: -0.55, rKnee: 0.15,
          lShoulderX: -0.6, lShoulderZ: 0.9, rShoulderX: -0.6, rShoulderZ: -0.9,
        });
        if (this.onImpact) {
          this.onImpact({ puppet: attacker, worldPos: attacker.getTorsoWorldPos(), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      }

      const distXZ = Math.hypot(
        attacker.root.position.x - victim.root.position.x,
        attacker.root.position.z - victim.root.position.z
      );
      if (this.phaseFlags.kicked && !this.phaseFlags.hit && (distXZ < 7.8 || t > 1.3)) {
        this.phaseFlags.hit = true;
        const dir = this.currentAction.kickDir || new THREE.Vector3(0.7, 0, 0.7);
        const midPos = new THREE.Vector3().addVectors(attacker.root.position, victim.root.position).multiplyScalar(0.5);
        midPos.y = 13.0;

        this._emitImpact(attacker, midPos, 'muppet', 'foot', 20.5, dir, 'DROPKICK_HIT');
        victim.triggerSquash(0.68);
        this.city.spawnLintBurst(midPos, new THREE.Color(victim.primaryColor).getHex(), 30);

        victim.launchBallistic(dir.x * 32, 14.5, dir.z * 32, 6.4, -5.2, 5.2, this.profileKey);
        attacker.vel.set(-dir.x * 11, 8.5, -dir.z * 11);
        attacker.tumbleVelX = -3.6;
      }
    }

    // ---- 6. ATHLETIC LEAPING CANNONBALL TAXI STOMP! ----
    else if (act.type === 'TAXI_STOMP') {
      if (t < 0.85) {
        // Deep squat coil before explosive leap!
        attacker.setPoseTargets({
          pelvisDrop: 1.9, spinePitch: 0.42,
          lHipX: -0.9, lKnee: 1.55, rHipX: -0.9, rKnee: 1.55,
          lShoulderX: 0.55, rShoulderX: 0.55, lElbow: -0.4, rElbow: -0.4,
        });
        attacker.mouthOpen = 0.75;
      } else if (!this.phaseFlags.jumped) {
        this.phaseFlags.jumped = true;
        attacker.launchBallistic(
          (-4.2 - attacker.root.position.x) * 1.4,
          17.8,
          (7.5 - attacker.root.position.z) * 1.4,
          0.22, 0, 0,
          this.profileKey
        );
        if (this.onImpact) {
          this.onImpact({ puppet: attacker, worldPos: attacker.getTorsoWorldPos(), result: null, eventTag: 'LAUNCH_WHOOSH' });
        }
      } else if (!this.phaseFlags.stomped && t > 1.75) {
        this.phaseFlags.stomped = true;
        const stompPos = new THREE.Vector3(-4.2, 1.2, 7.5);
        const res = this._emitImpact(attacker, stompPos, 'carRoof', 'foot', 14.5, new THREE.Vector3(0, -1, 0), 'TAXI_STOMP');
        attacker.triggerSquash(res.foamSquishStrain * 0.82);
        attacker.browAnger = res.structuralBroken ? 0.95 : -0.82;
      }
    }

    // ---- 7. BOXING CROSS HAYMAKER INTO SKYSCRAPER ----
    else if (act.type === 'BUILDING_HAYMAKER') {
      const corner = act.targetCorner;
      attacker.lookTarget.copy(corner);
      if (attacker.physicsMode === 'grounded') {
        attacker.facingAngle = Math.atan2(
          corner.x - attacker.root.position.x,
          corner.z - attacker.root.position.z
        );
      }
      if (t < 1.15) {
        attacker.setPoseTargets({
          pelvisDrop: 0.95, spinePitch: 0.16, spineTwist: -0.92,
          rShoulderX: -1.55, rShoulderZ: -1.15, rElbow: -0.95, rFist: 1.0,
          lShoulderX: -1.35, lElbow: -1.4, lFist: 1.0,
        });
        attacker.mouthOpen = 0.75;
      } else if (t < 1.7) {
        attacker.setPoseTargets({
          pelvisDrop: 0.65, spinePitch: 0.28, spineTwist: 0.88,
          rShoulderX: -1.55, rShoulderZ: 0.28, rElbow: -0.1, rFist: 1.0,
        });
        if (!this.phaseFlags.punched && t > 1.32) {
          this.phaseFlags.punched = true;
          const dir = new THREE.Vector3().subVectors(corner, attacker.root.position).normalize();
          const res = this._emitImpact(attacker, corner, 'curtainGlass', 'fist', 18.2, dir, 'TOWER_PUNCH');
          attacker.triggerSquash(res.foamSquishStrain, 'right');
          attacker.browAnger = res.structuralBroken ? 0.95 : -0.9;
          if (!res.structuralBroken) {
            attacker.launchBallistic(-dir.x * 10.5, 7.2, -dir.z * 10.5, -2.0, 0.5, 0, this.profileKey);
          }
        }
      }
    }

    // ---- STEP BOTH TITANS & DYNAMIC COLLISIONS ----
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
