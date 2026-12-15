import { buildFingers, setGrip } from './hands.js';
import { Footwork, reach } from './kinematics.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { fleecePile, pileMaterial } from './fibers.js';
import { createAntronFleeceTextures } from './textures.js';
import { solveImpact, computeAirGustMS, MATERIAL_PROFILES, GRAVITY } from '../physics/muppetPhysics.js';

function flightFor(profile) {
  if (profile === 'authentic') return { gravity: GRAVITY * 1.65, drag: 0.52 };
  if (profile === 'waterlogged') return { gravity: GRAVITY * 2.15, drag: 0.28 };
  return { gravity: GRAVITY * 2.5, drag: 0.12 };
}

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
    this.backFall = false;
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
    this.footwork = new Footwork(this);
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
      bumpScale: 0.069,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 1.0,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(this.primaryColor).lerp(new THREE.Color(0xfff4e0), 0.135),
    });
    this.materials.fleece = fleeceMat;

    const furTuftMat = pileMaterial(this.primaryColor);
    this.materials.furTuft = furTuftMat;

    // Stitched heavy wool-felt anthropomorphic garments
    const vestMat = new THREE.MeshPhysicalMaterial({
      color: this.vestColor,
      roughness: 0.88,
      metalness: 0.04,
      sheen: 0.65,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0x73809b),
      bumpMap: fleeceTex.bumpMap, bumpScale: 0.04,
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
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.88 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.65 });
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0xd9a838, roughness: 0.35, metalness: 0.6 });

    const feltMouthMat = new THREE.MeshStandardMaterial({ color: 0x4f0a13, roughness: 0.96 });
    const tongueMat = new THREE.MeshStandardMaterial({ color: 0xe65c73, roughness: 0.88 });
    const noseMat = new THREE.MeshPhysicalMaterial({
      color: this.noseColor,
      roughness: 0.84,
      sheen: 0.88,
      sheenColor: new THREE.Color(0x776677),
    });
    const browMat = new THREE.MeshPhysicalMaterial({
      color: this.browColor,
      roughness: 0.92,
      sheen: 0.92,
      sheenColor: new THREE.Color(0x776677),
    });
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: this.accentColor,
      roughness: 0.8,
      sheen: 0.8,
      sheenColor: new THREE.Color(0x776677),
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

    const pelvisMesh = this.pelvisMesh = new THREE.Mesh(new THREE.SphereGeometry(3.0, 18, 14), pantsMat);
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

      const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(1.18, 1.85, 8, 20), shoeMat);
      shoeUpper.rotation.x = Math.PI / 2;
      shoeUpper.scale.set(1.05, 1.0, 0.88);
      shoeUpper.position.y = 0.05;
      shoeUpper.castShadow = true;
      shoeUpper.receiveShadow = true;
      footGroup.add(shoeUpper);

      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(1.18, 20, 14), trimMat);
      toeCap.scale.set(1.04, 0.79, 0.92);
      toeCap.position.set(0, -0.05, 1.48);
      toeCap.castShadow = true;
      footGroup.add(toeCap);

      // Give the fabric and toe cap a flat contact patch of their own.
      for (const part of [shoeUpper, toeCap]) {
        part.updateMatrix();
        part.geometry.applyMatrix4(part.matrix);
        part.position.setScalar(0);
        part.rotation.set(0,0,0);
        part.scale.setScalar(1);
        const vertices = part.geometry.attributes.position;
        for (let i = 0; i < vertices.count; i++) {
          vertices.setY(i, Math.max(-0.88, vertices.getY(i)));
        }
        part.geometry.computeVertexNormals();
      }

      for (let i = 0; i < 3; i++) {
        const lace = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 1.22, 3, 8), trimMat);
        lace.position.set(0,1.0,0.12 + i * 0.4);
        lace.rotation.z = Math.PI / 2;
        footGroup.add(lace);
      }
      ankle.add(footGroup);
      return { hip, knee, ankle, footGroup, shoeUpper, toeCap };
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

    this.shoeParts = [leftLeg.shoeUpper, leftLeg.toeCap, rightLeg.shoeUpper, rightLeg.toeCap];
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
    const chestCore = this.chestCore = new THREE.Mesh(new THREE.SphereGeometry(3.55, 20, 16), fleeceMat);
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
      const vestFront = new THREE.Mesh(new RoundedBoxGeometry(2.28, 6.35, 1.54, 4, 0.64), vestMat);
      vestFront.position.set(side * 2.1, 0.9, 2.36);
      vestFront.rotation.y = side * 0.28;
      vestFront.castShadow = true;
      this.chestPivot.add(vestFront);

      // Lapel / accent trim stripe
      const lapel = new THREE.Mesh(new RoundedBoxGeometry(0.35, 5.6, 0.35, 2, 0.16), accentMat);
      lapel.position.set(side * 1.15, 1.15, 3.25);
      lapel.rotation.z = -side * 0.1;
      this.chestPivot.add(lapel);
    }
    const vestBack = new THREE.Mesh(new THREE.CylinderGeometry(3.78, 3.22, 6.2, 40, 1, true, Math.PI * 0.11, Math.PI * 1.78), vestMat);
    vestBack.scale.set(1.18, 1, 0.94);
    vestMat.side = THREE.DoubleSide;
    vestBack.position.set(0, 0.85, -0.15);
    vestBack.castShadow = true;
    this.chestPivot.add(vestBack);

    // Leave room for strands to bend without crossing the lapels or collar seam.
    fleecePile(chestCore, furTuftMat, 3500, 0.44, {
      includeRoot: ({ x, y, z }) => y > 2.3 || (z > 0 && Math.abs(x) < 0.57)
    });
    const collarPile = pileMaterial(this.accentColor);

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
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.82 + (i % 3) * 0.13,12,9), accentMat);
        puff.position.set(Math.cos(a) * 2.9, Math.sin(i * 2.0) * 0.22, Math.sin(a) * 2.5);
        puff.castShadow = true;
        fleecePile(puff,collarPile,490,0.45);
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

      const fingers = buildFingers(side, fleeceMat);
      setGrip(fingers, 0.85);
      handPivot.add(fingers);

      for (const mesh of [deltoid,upperArm]) fleecePile(mesh,furTuftMat,2000,0.34);
      // Stop the pile on either side of the wrist wrap.
      fleecePile(forearm,furTuftMat,2000,0.34, { includeRoot: root => root.y > -0.72 });
      fleecePile(palm,furTuftMat,1300,0.13, { includeRoot: root => root.y < 0.24 });
      return { shoulder, elbow, handPivot, fingers, palm };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.leftPalm = leftArm.palm;
    this.leftShoulder = leftArm.shoulder;
    this.leftElbow = leftArm.elbow;
    this.leftHandPivot = leftArm.handPivot;
    this.leftFingers = leftArm.fingers;

    this.rightPalm = rightArm.palm;
    this.rightShoulder = rightArm.shoulder;
    this.rightElbow = rightArm.elbow;
    this.rightHandPivot = rightArm.handPivot;
    this.rightFingers = rightArm.fingers;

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

    const jawOuter = this.jawOuter = new THREE.Mesh(new THREE.SphereGeometry(2.35, 18, 12, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52), fleeceMat);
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

    const skull = this.skull = new THREE.Mesh(new THREE.SphereGeometry(2.52, 20, 16), fleeceMat);
    skull.position.set(0, 1.9, 0.65);
    skull.scale.set(1.02, 1.12, 1.16);
    skull.castShadow = true;
    skull.receiveShadow = true;
    this.upperHead.add(skull);

    const snout = this.snout = new THREE.Mesh(new THREE.SphereGeometry(1.98, 16, 12), fleeceMat);
    snout.position.set(0, 0.86, 2.25);
    snout.scale.set(1.22, 0.54, 0.92);
    snout.castShadow = true;
    this.upperHead.add(snout);

    // Shaggy plush mop-top hair reaching 24.38m (80 ft)!
    fleecePile(skull, furTuftMat, 9500, 0.42);
    fleecePile(skull, furTuftMat, 16000, this.hasEars ? 1.48 : 1.15, { mane: true });
    fleecePile(snout, furTuftMat, 3300, 0.22);
    fleecePile(jawOuter, furTuftMat, 2600, 0.31);
    this.headPivot.scale.setScalar(1.16);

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
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 16), pupilMat);
      pupil.scale.set(1, 1, 0.54);
      pupil.position.set(0, 0.04, 0.85);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.11,10,8),new THREE.MeshBasicMaterial({color:0xffffff}));
      glint.position.set(-0.13,0.15,0.415);
      pupil.add(glint);
      group.add(pupil);
      return pupil;
    };

    this.leftPupil = buildEye(this.leftEyeGroup);
    this.rightPupil = buildEye(this.rightEyeGroup);
    this.upperHead.add(this.leftEyeGroup, this.rightEyeGroup);

    // Heavy expressive shaggy brows
    this.leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.56, 6, 10), browMat);
    this.leftBrow.rotation.z = Math.PI / 2 - 0.25;
    this.leftBrow.position.set(-1.04, 3.95, 2.95);
    this.leftBrow.castShadow = true;

    this.rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.56, 6, 10), browMat);
    this.rightBrow.rotation.z = Math.PI / 2 + 0.25;
    this.rightBrow.position.set(1.04, 3.95, 2.95);
    this.rightBrow.castShadow = true;
    this.upperHead.add(this.leftBrow, this.rightBrow);

    const brows = pileMaterial(this.browColor);
    for (const brow of [this.leftBrow,this.rightBrow]) fleecePile(brow,brows,1000,0.23);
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

  applyMaterialProfile(profileKey) {
    if (profileKey === 'waterlogged') {
      this.materials.fleece.color.setHex(0xb8c9da);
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
    const massFlightScale = profileKey === 'denseKaiju' ? 0.79 : (profileKey === 'waterlogged' ? 0.9 : 1.04);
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

  triggerSquash(amount = 0.32, isFist = null) {
    if (isFist === 'right') {
      this.rightFistSquish = Math.min(0.76, amount);
    } else if (isFist === 'left') {
      this.leftFistSquish = Math.min(0.76, amount);
    } else if (this.backFall) {
      // On the back, local depth is vertical. Compress against the road.
      this.squash.vz -= amount * 4.5;
      this.squash.vx += amount * 1.8;
      this.squash.vy += amount * 1.2;
    } else {
      this.squash.vy -= amount * 5.3;
      this.squash.vx += amount * 3.0;
      this.squash.vz += amount * 3.0;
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

  // Vertical support of the posed ellipsoids and sneakers. In a fall
  // the lowest part changes as the knees tuck and the shoulders roll.
  floorOffset() {
    let bottom = Infinity;
    for (const mesh of [this.pelvisMesh, this.chestCore, this.skull, this.snout, this.jawOuter,
      this.leftKnee, this.rightKnee, this.leftShoulder, this.rightShoulder,
      this.leftHandPivot, this.rightHandPivot, this.leftElbow, this.rightElbow]) {
      const m = mesh.matrixWorld.elements;
      const radius = mesh.geometry?.parameters.radius ?? 1.32;
      bottom = Math.min(bottom, m[13] - radius * Math.hypot(m[1],m[5],m[9]));
    }
    for (const part of this.shoeParts) {
      const m = part.matrixWorld.elements;
      const xyz = part.geometry.attributes.position.array;
      for (let i = 0; i < xyz.length; i += 3) {
        bottom = Math.min(bottom, m[13] + m[1]*xyz[i] + m[5]*xyz[i+1] + m[9]*xyz[i+2]);
      }
    }
    return bottom;
  }

  resolveFloor(profileKey, city, onCollision) {
    if (this.footwork.active || this.physicsMode === 'grappled') return;
    const bottom = this.floorOffset();
    if (this.physicsMode === 'airborne' && (bottom > 0 || this.vel.y >= 0)) return;
    this.comY -= bottom;
    this.tumblePivot.position.y = this.comY;
    this.tumblePivot.updateMatrixWorld(true);
    if (this.physicsMode !== 'airborne') return;

    const speed = -this.vel.y;
    const stomp = this.stomping;
    const first = ++this.groundBounceCount === 1;
    if (first && speed > 4.2) {
      this.triggerSquash(Math.min(0.41, 0.1 + speed * 0.013));
      const point = stomp ? this.leftFoot.getWorldPosition(new THREE.Vector3()) : this.root.position.clone();
      point.y = 1.3;
      const car = city.findNearestVehicle(point, stomp ? 4.8 : 5.5);
      const pole = city.findNearestPole(point, 7);
      if (car) point.set(car.x,1.3,car.z);
      onCollision?.(this, point, car ? 'carRoof' : 'streetProp', stomp ? 'foot' : 'torso',
        speed, new THREE.Vector3(0,-1,0), stomp && car ? 'TAXI_STOMP' : 'BODY_LANDING');
      if (pole) onCollision?.(this, new THREE.Vector3(pole.x,4,pole.z), 'lamppost', 'knee',
        Math.max(9.5, speed * 0.72), this.vel.clone().normalize(), 'POLE_CLIP');
    }
    this.flyingKick = this.stomping = false;
    const bounce = profileKey === 'authentic' ? 0.19 : profileKey === 'waterlogged' ? 0.1 : 0.05;
    this.vel.multiplyScalar(0.32);
    if (!stomp && !this.backFall && first && speed * bounce > 3.6) {
      this.vel.y = speed * bounce;
      this.tumbleVelX *= 0.12;
      this.tumbleVelZ *= 0.12;
      this.spinVelY *= 0.18;
    } else {
      this.vel.y = 0;
      this.physicsMode = stomp ? 'grounded' : 'tumbled';
      this.recoveryTimer = 0.63;
      if (this.backFall) {
        this.backFall = false;
        this.vel.multiplyScalar(0.52);
        this.setPoseTargets({ lHipX: 0.06, rHipX: -0.21, lKnee: 0.33, rKnee: 0.83, spinePitch: 0.04 });
      }
      if (stomp) {
        this.targetPos.copy(this.root.position);
        this.vel.set(0,0,0);
        this.footwork.advance(this, 0);
        this.comY = this.tumblePivot.position.y = this.squash.y * 11.8;
        this.footwork.plant(this);
        this.root.updateMatrixWorld(true);
        this.browAnger = 0.85;
        this.setPoseTargets({ pelvisDrop: 2.05, spinePitch: 0.4, lHipX: -0.8, rHipX: -0.8,
          lKnee: 1.55, rKnee: 1.55, lAnkle: -0.75, rAnkle: -0.75 });
      }
    }
  }

  update(dt, time, profileKey, city, onDynamicCollision) {
    const p = MATERIAL_PROFILES[profileKey] || MATERIAL_PROFILES.authentic;
    const soft = p.softSquishFactor;
    this.wallHitCooldown = Math.max(0, this.wallHitCooldown - dt);
    this.breathPhase += dt * 2.6;

    // 1. KINEMATICS & REAL BALLISTIC FLIGHT
    if (this.physicsMode === 'airborne') {
      const { gravity: gravityEff, drag: airDrag } = flightFor(profileKey);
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

      if (this.backFall) {
        // Keep the shoulders low and the chin tucked for a broad back landing.
        this.setPoseTargets({ spinePitch: 0.12, lHipX: -0.43, rHipX: -0.66, lKnee: 0.56, rKnee: 0.84,
          lShoulderX: -0.16, rShoulderX: -0.19, lShoulderZ: -0.85, rShoulderZ: 0.85,
          lElbow: -0.24, rElbow: -0.29, lFist: 0.14, rFist: 0.14 });
      } else {
        // Tuck the chin on back falls and brace the arms on forward falls.
        this.mouthOpen = 0.72 + Math.sin(time * 14) * 0.14;
        this.setPoseTargets({
          pelvisDrop: 0.5,
          spinePitch: this.tumbleX < 0 ? 0.18 : -0.18,
          lHipX: -0.75 + Math.sin(time * 5) * 0.17, lKnee: 1.05,
          rHipX: -0.45 - Math.sin(time * 5) * 0.17, rKnee: 0.95,
          lShoulderX: -2.2 + Math.sin(time * 5) * 0.16, lShoulderZ: 0.78, lElbow: -0.65, lFist: 0.05,
          rShoulderX: -2.2 - Math.sin(time * 5) * 0.16, rShoulderZ: -0.78, rElbow: -0.65, rFist: 0.05,
        });
      }

      if (this.flyingKick || this.stomping) {
        this.setPoseTargets({ lHipX: -0.24, rHipX: -0.18, lKnee: 0.28, rKnee: 0.22, lAnkle: -0.04, rAnkle: -0.04,
          lShoulderX: -0.48, rShoulderX: -0.48, lShoulderZ: -0.95, rShoulderZ: 0.95 });
      }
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

            const wallBounce = profileKey === 'authentic' ? 0.33 : (profileKey === 'waterlogged' ? 0.26 : 0.18);
            const vn = this.vel.dot(normal);
            if (vn < 0) this.vel.addScaledVector(normal, -(1 + wallBounce) * vn);
            this.vel.y = Math.max(this.vel.y * 0.55, 2.5);
            this.tumbleVelX *= -0.58;
            this.tumbleVelZ *= -0.58;
            this.wallHitCooldown = 0.45;

            this.triggerSquash(0.39);
            if (onDynamicCollision) {
              const toEdge = normal.x ? b.halfD - Math.abs(hitPos.z - b.z)
                : b.halfW - Math.abs(hitPos.x - b.x);
              onDynamicCollision(this, hitPos, b.targetType, 'torso', impactSpeed, normal.clone().negate(), 'WALL_SLAM', toEdge);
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

    } else if (this.physicsMode === 'tumbled') {
      this.flyingKick = this.stomping = false;
      this.vel.multiplyScalar(Math.exp(-7.0 * dt));
      this.root.position.x = THREE.MathUtils.clamp(this.root.position.x + this.vel.x * dt, -25, 25);
      this.root.position.z = THREE.MathUtils.clamp(this.root.position.z + this.vel.z * dt, -25, 25);
      this.tumbleX = Math.atan2(Math.sin(this.tumbleX), Math.cos(this.tumbleX));
      this.tumbleZ = Math.atan2(Math.sin(this.tumbleZ), Math.cos(this.tumbleZ));

      this.recoveryTimer -= dt;
      if (this.recoveryTimer <= 0) {
        this.physicsMode = 'gettingUp';
        this.getUpProgress = 0;
      }
    } else if (this.physicsMode === 'gettingUp') {
      // Roll to a crouch, brace both feet, then straighten the legs.
      this.getUpProgress = Math.min(1, this.getUpProgress + dt / 1.52);
      const u = this.getUpProgress;
      const unwind = Math.exp(-dt * (1.1 + 13 * u));
      this.tumbleX *= unwind;
      this.tumbleZ *= unwind;
      this.tumbleVelX = 0;
      this.tumbleVelZ = 0;
      this.spinVelY = 0;

      const kneel = Math.sin(u * Math.PI);
      this.setPoseTargets({
        pelvisDrop: 0.42 + kneel * 2.8,
        spinePitch: 0.1 + kneel * 0.55,
        lHipX: -0.35 - kneel * 0.95, lKnee: 0.65 + kneel * 1.15, lAnkle: -0.3 - kneel * 0.25,
        rHipX: -0.25 + kneel * 0.35, rKnee: 0.55 + kneel * 1.1, rAnkle: -0.25,
        rShoulderX: -1.1 + kneel * 0.45, rShoulderZ: -0.35, rElbow: -1.4 + kneel * 1.0, rFist: 0.5,
        lShoulderX: -1.0, lShoulderZ: 0.4, lElbow: -1.3, lFist: 0.8,
      });

      const turn = this.facingAngle - this.root.rotation.y;
      this.root.rotation.y += Math.atan2(Math.sin(turn),Math.cos(turn)) * Math.min(1,dt*6);
      if (u >= 0.52) {
        this.tumbleX = this.tumbleZ = 0;
        this.targetPos.copy(this.root.position);
        this.vel.set(0,0,0);
        this.footwork.advance(this,dt);
      }
      if (u >= 1) {
        this.physicsMode = 'grounded';
        this.browAnger = 0.85;
        this.resetCombatStance();
      }
    } else if (this.physicsMode === 'grappled' && this.backFall) {
      this.browAnger = -0.9;
      this.setPoseTargets({ spinePitch: 0.13, spineTwist: 0, spineRoll: 0,
        lHipX: -0.58, rHipX: -0.8, lKnee: 1.04, rKnee: 1.32, lAnkle: -0.4, rAnkle: -0.4,
        lShoulderX: -0.62, rShoulderX: -0.75, lShoulderZ: -0.63, rShoulderZ: 0.63,
        lElbow: -1.46, rElbow: -1.3, lFist: 0.24, rFist: 0.24 });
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
      const delta = this.targetPos.clone().sub(this.root.position);
      const speedLimit = profileKey === 'authentic' ? 9.5 : 8;
      const desired = delta.multiplyScalar(3.1).clampLength(0, speedLimit);
      this.vel.add(desired.sub(this.vel).clampLength(0, 24 * dt));
      this.root.position.addScaledVector(this.vel, dt);
      const diff = this.facingAngle - this.root.rotation.y;
      const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.root.rotation.y += THREE.MathUtils.clamp(turn * 6, -2.15, 2.15) * dt;
      this.footwork.advance(this, dt);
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

    const planted = this.physicsMode === 'grounded' ||
      (this.physicsMode === 'gettingUp' && this.getUpProgress >= 0.52);
    if (!planted) {
      if (this.footwork.active) {
        this.footwork.reset();
        this.releaseTime = 0;
      }
      this.releaseTime = (this.releaseTime ?? 1) + dt;
      this.pelvisPivot.position.x = 0;
      for (const { side, hip, knee, ankle } of this.footwork.feet) {
        const key = side < 0 ? 'l' : 'r';
        // Carry the loaded stance through takeoff without snapping back
        // to the neutral leg angles on the first airborne frame.
        const blend = Math.min(1, this.releaseTime / 0.1);
        const angle = new THREE.Euler();
        const pose = new THREE.Quaternion();
        hip.quaternion.slerp(pose.setFromEuler(angle.set(cp[key+'HipX'],0,cp[key+'HipZ'])), blend);
        knee.quaternion.slerp(pose.setFromEuler(angle.set(cp[key+'Knee'],0,0)), blend);
        ankle.quaternion.slerp(pose.setFromEuler(angle.set(cp[key+'Ankle'],0,0)), blend);
        ankle.scale.lerp(new THREE.Vector3(1,1,1), blend);
      }
    } else if (!this.footwork.active) {
      this.footwork.advance(this, 0);
    }

    this.leftShoulder.rotation.set(cp.lShoulderX, 0, cp.lShoulderZ);
    this.leftElbow.rotation.set(cp.lElbow, 0, 0);
    setGrip(this.leftFingers, cp.lFist);

    this.rightShoulder.rotation.set(cp.rShoulderX, 0, cp.rShoulderZ);
    this.rightElbow.rotation.set(cp.rElbow, 0, 0);
    setGrip(this.rightFingers, cp.rFist);

    // 3. SOFT-BODY POLYFOAM SQUASH & FACIAL EXPRESSION
    const kSquash = profileKey === 'denseKaiju' ? 115 : 65;
    const cSquash = profileKey === 'denseKaiju' ? 16 : 7.5;
    const restY = profileKey === 'waterlogged' ? 0.92 : 1.0;
    const restXZ = profileKey === 'waterlogged' ? 1.04 : 1.0;

    this.squash.vy += (-kSquash * (this.squash.y - restY) - cSquash * this.squash.vy) * dt;
    this.squash.vx += (-kSquash * (this.squash.x - restXZ) - cSquash * this.squash.vx) * dt;
    this.squash.vz += (-kSquash * (this.squash.z - restXZ) - cSquash * this.squash.vz) * dt;

    this.squash.y = THREE.MathUtils.clamp(this.squash.y + this.squash.vy * dt, 0.54, 1.38);
    this.squash.x = THREE.MathUtils.clamp(this.squash.x + this.squash.vx * dt, 0.70, 1.44);
    this.squash.z = THREE.MathUtils.clamp(this.squash.z + this.squash.vz * dt, 0.70, 1.44);

    if (planted) this.comY = 11.8 * this.squash.y;
    this.tumblePivot.position.y = this.comY;
    this.tumblePivot.rotation.set(this.tumbleX, 0, this.tumbleZ);
    this.bodySquashGroup.scale.set(this.squash.x, this.squash.y, this.squash.z);

    if (planted) this.footwork.plant(this);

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
    const targetNeckYaw = THREE.MathUtils.clamp(wrappedYaw, -0.68, 0.68) * (this.physicsMode === 'grounded' ? 0.34 : 0.9);
    const targetNeckPitch = THREE.MathUtils.clamp(-cp.spinePitch * 0.7 - Math.atan2(toLook.y, Math.hypot(toLook.x, toLook.z)), -0.4, 0.35);

    this.neckPivot.rotation.y += (targetNeckYaw - this.neckPivot.rotation.y) * Math.min(1, dt * 8.0);
    this.neckPivot.rotation.x += (targetNeckPitch - this.neckPivot.rotation.x) * Math.min(1, dt * 8.0);

    // Subtle secondary foam head inertia & mouth articulation
    this.headWobble.vx += (-28 * this.headWobble.x - 4.4 * this.headWobble.vx) * dt;
    this.headWobble.vz += (-28 * this.headWobble.z - 4.4 * this.headWobble.vz) * dt;
    this.headWobble.x = THREE.MathUtils.clamp(this.headWobble.x + this.headWobble.vx * dt, -0.35, 0.35);
    this.headWobble.z = THREE.MathUtils.clamp(this.headWobble.z + this.headWobble.vz * dt, -0.35, 0.35);

    this.mouthVel += (-42 * (this.mouthOpen - 0.12) - 5.6 * this.mouthVel) * dt;
    this.mouthOpen = THREE.MathUtils.clamp(this.mouthOpen + this.mouthVel * dt, 0.03, 0.96);
    this.upperHead.rotation.x = -this.mouthOpen * 0.22 + this.headWobble.x;
    this.lowerJaw.rotation.x = this.mouthOpen * 0.67;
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

    this.leftBrow.rotation.z = Math.PI / 2 + 0.36 * this.browAnger;
    this.rightBrow.rotation.z = Math.PI / 2 - 0.36 * this.browAnger;
    const blink = Math.pow(Math.max(0, Math.cos(this.breathPhase * 0.63)), 170);
    this.leftEyeGroup.scale.y = this.rightEyeGroup.scale.y = 1 - blink * 0.88;
    this.leftBrow.position.y = 4.08 - this.browAnger * 0.16;
    this.rightBrow.position.y = 4.08 - this.browAnger * 0.16;

    this.root.updateMatrixWorld(true);
    this.resolveFloor(profileKey, city, onDynamicCollision);
  }

  trackHands(dt) {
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
      primaryColor: '#ff7922',
      secondaryColor: '#bf3e0f',
      noseColor: '#7a2c8a',
      accentColor: '#19a89d',
      browColor: '#461533',
      vestColor: '#25354a',
      pantsColor: '#28303b',
      shoeColor: '#c93b2b',
      startX: -10,
      startZ: 0,
      startRot: Math.PI * 0.42,
      hasBowtie: true,
      hasCollar: false,
      hasEars: false,
    });

    this.growlda = new MuppetPuppet(scene, {
      id: 'growlda',
      name: 'Growlda (80ft Teal Titan)',
      primaryColor: '#09c5bd',
      secondaryColor: '#087484',
      noseColor: '#f2c12e',
      accentColor: '#eb3b8b',
      browColor: '#c42170',
      vestColor: '#591e40',
      pantsColor: '#242933',
      shoeColor: '#2c6eb5',
      startX: 10,
      startZ: 0,
      startRot: -Math.PI * 0.42,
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

    this.startAction('MEGA_UPPERCUT');
  }

  setMaterialProfile(profileKey) {
    this.profileKey = profileKey;
    for (const p of this.puppets) {
      p.applyMaterialProfile(profileKey);
    }
  }

  queueManualAction(type) {
    // Finish a flight before accepting a new windup. Last input wins.
    if (this.puppets.every(p => p.physicsMode === 'grounded')) this.startAction(type);
    else this.queued = type;
  }

  startAction(type) {
    this.queued = null;
    const [left, right] = this.barnaby.root.position.x <= this.growlda.root.position.x
      ? this.puppets : [this.growlda, this.barnaby];
    const attacker = this.attackerToggle++ % 2 ? right : left;
    const victim = attacker === left ? right : left;
    const sign = attacker === left ? 1 : -1;
    const spacing = {
      SPEAR_TACKLE: [15, 8], OVERHEAD_HURL: [5, 6.5], SUPLEX_BODY_SLAM: [5, 5.25],
      MEGA_UPPERCUT: [5.8, 5.8], FLYING_DROPKICK: [15, 10], TAXI_STOMP: [9, 11],
      BUILDING_HAYMAKER: [16, 7],
    }[type];
    this.currentAction = { type, attacker, victim, sign, ready: false, finished: false };
    this.actionTimer = 0;
    this.phaseFlags = {};
    this.recovery = 0;
    for (const p of this.puppets) p.resetCombatStance();
    attacker.targetPos.set(-sign * spacing[0], 0, type === 'BUILDING_HAYMAKER' ? -16 : 0);
    victim.targetPos.set(sign * spacing[1], 0, 0);
  }

  _pickNextAction() {
    const sequence = ['OVERHEAD_HURL','FLYING_DROPKICK','TAXI_STOMP','SUPLEX_BODY_SLAM',
      'SPEAR_TACKLE','BUILDING_HAYMAKER','MEGA_UPPERCUT'];
    this.startAction(this.queued || sequence[this.cycleIndex++ % sequence.length]);
  }

  _emitImpact(puppet, worldPos, targetType, bodyPart, impactSpeedMS, impactDir, eventTag = null, wallEdgeDistanceM) {
    const result = solveImpact({
      profileKey: this.profileKey,
      bodyPart,
      targetType,
      impactSpeedMS,
      wallEdgeDistanceM,
      hasWindows: eventTag === 'WALL_SLAM' || eventTag === 'TOWER_PUNCH',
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

  _supportSlam({ attacker, victim, sign }, weight, lift) {
    // Project each grip onto the posed fleece surface. Freeze the targets
    // in chest space on release so the arms don't chase the falling body.
    const flags = this.phaseFlags;
    for (const side of [-1,1]) {
      const arm = side < 0 ? 'left' : 'right';
      if (!flags.thrown) {
        const part = side === sign ? victim.chestCore : victim.pelvisMesh;
        const centre = part.getWorldPosition(new THREE.Vector3());
        const direction = new THREE.Vector3(-sign, -lift*0.82, -sign*side*(0.68-0.57*lift)).normalize();
        const local = part.worldToLocal(centre.add(direction));
        const grip = part.localToWorld(local.setLength(part.geometry.parameters.radius));
        flags[arm] = attacker.chestPivot.worldToLocal(grip.addScaledVector(direction,0.61));
      }
      reach(attacker[arm+'Shoulder'], attacker[arm+'Elbow'], attacker[arm+'HandPivot'],
        flags[arm], new THREE.Vector3(side*0.78,-1,-0.22), weight);
    }
  }

  update(dt, time) {
    const act = this.currentAction;
    const { attacker: a, victim: v, sign: s, type } = act;
    const flag = this.phaseFlags;
    const grounded = this.puppets.every(p => p.physicsMode === 'grounded');
    if (this.queued && grounded) return this._pickNextAction();

    for (const p of this.puppets) {
      const other = p === a ? v : a;
      other.getHeadWorldPos(p.lookTarget);
      if (p.physicsMode === 'grounded' || p.physicsMode === 'gettingUp') {
        // Open the shoulders to the audience, eyes still locked on the opponent.
        const dx = other.root.position.x - p.root.position.x;
        const dz = other.root.position.z - p.root.position.z;
        p.facingAngle = Math.atan2(dx, dz + Math.abs(dx) * 0.48);
      }
    }

    if (type === 'BUILDING_HAYMAKER' && !act.finished) {
      a.facingAngle = -s * Math.PI * 0.75;
      a.lookTarget.set(-s*22.5,17,-22.5);
    }

    if (!act.ready && grounded && this.puppets.every(p => p.root.position.distanceTo(p.targetPos) < 0.9)) {
      act.ready = true;
    }
    if (act.ready) this.actionTimer += dt;
    const t = this.actionTimer;
    const phase = (start, length) => THREE.MathUtils.smoothstep(t, start, start + length);
    const cue = (tag, p = a) => this.onImpact?.({ puppet: p, worldPos: p.getTorsoWorldPos(), eventTag: tag });
    const forward = new THREE.Vector3(s, 0, 0);
    let punch;
    const slam = type === 'SUPLEX_BODY_SLAM';
    const liftStart = 0.82, release = 2.35;
    const scoop = slam ? phase(liftStart,1.16) : 0;
    const kick = type === 'FLYING_DROPKICK';
    const launch = (p, x, y, z, roll, tilt, spin) =>
      p.launchBallistic(x, y, z, roll, tilt, spin, this.profileKey);
    const finish = () => {
      act.finished = true;
      a.resetCombatStance();
      v.resetCombatStance();
    };

    if (!act.ready || act.finished) {
      // Breathing, stalking and feinting during the walk back to marks.
      for (const p of this.puppets) {
        if (p.physicsMode !== 'grounded') continue;
        if (p === a && type === 'TAXI_STOMP' && act.finished && !flag.recovered) {
          if (!flag.planted) flag.planted = t;
          if (t - flag.planted < 0.29) continue;
          flag.recovered = true;
          a.resetCombatStance();
        }
        const bob = Math.sin(p.breathPhase * 1.7);
        p.setPoseTargets({ spineTwist: bob * 0.13, lShoulderX: -0.97 + bob * 0.17,
          rShoulderX: -1.1 - bob * 0.17, pelvisDrop: 0.58 + 0.19 * bob });
        p.mouthOpen = 0.35 + 0.15 * bob;
      }
    } else if (type === 'MEGA_UPPERCUT') {
      // The far arm jabs, the camera-side arm drives up under the chin.
      a.facingAngle = s * 1.47;
      if (t < 1.46) {
        const extend = phase(0.66, 0.35) - phase(1.12, 0.34);
        a.setPoseTargets({ spinePitch: 0.12 + extend * 0.19, spineTwist: -s * extend * 0.79,
          pelvisDrop: 0.58, spineRoll: -s * 0.05 * extend });
        a.mouthOpen = 0.46 + Math.sin(6 * t) * 0.19;
        punch = { tag: 'JAB', side: s, extend, drive: forward };
      } else {
        if (!flag.UPPERCUT_LAUNCH) v.resetCombatStance();
        const coil = phase(1.46, 0.38);
        const drive = phase(1.85, 0.37);
        const extend = drive - phase(2.34, 0.45);
        const arm = s > 0 ? 'l' : 'r';
        a.setPoseTargets({ pelvisDrop: 0.58 + 1.55*coil - 1.96*drive, spinePitch: 0.12 + 0.27*coil - 0.17*drive,
          spineTwist: s*(-0.45*coil + drive*1.32), spineRoll: s*0.09*drive,
          [arm+'ShoulderX']: -1.05 + 1.12*coil - 2.54*drive, [arm+'Elbow']: -1.62 + 1.05*drive });
        punch = { tag: 'UPPERCUT_LAUNCH', side: -s, extend,
          drive: new THREE.Vector3(0.54*s, 0.84, 0) };
        if (t > 2.81) finish();
      }
    } else if (slam) {
      // Scoop the hips and upper back across the thrower's chest. Keep the
      // load in front, then accelerate it away before letting go.
      const load = phase(0,0.65);
      const lift = scoop;
      const drive = phase(2.04,0.62);
      if (flag.thrown && v.physicsMode !== 'airborne' && !flag.landed) flag.landed = t;
      const settle = flag.landed ? phase(flag.landed + 0.12,0.53) : 0;
      a.facingAngle = s * Math.PI/2;
      a.setPoseTargets({
        pelvisDrop: 0.48 + 2.05*(load-lift) + 1.53*(drive-settle),
        spinePitch: 0.1 + 0.43*load - 0.3*lift + 0.36*drive - 0.49*settle,
        spineRoll: 0, spineTwist: 0,
        lShoulderX: -1.2 - 0.84*lift + 1.56*drive - 0.48*settle,
        rShoulderX: -1.2 - 0.84*lift + 1.56*drive - 0.48*settle,
        lShoulderZ: -0.15, rShoulderZ: 0.15,
        lElbow: -0.47 - 0.86*settle, rElbow: -0.47 - 0.86*settle,
        lFist: 0.29 + 0.55*settle, rFist: 0.29 + 0.55*settle
      });
      if (t < liftStart) {
        v.facingAngle = -s * Math.PI/2;
        v.setPoseTargets({ spinePitch: -0.05, lShoulderX: -0.84, rShoulderX: -0.8,
          lElbow: -0.8, rElbow: -0.88, pelvisDrop: 0.52 + 0.42*load });
      } else if (!flag.thrown) {
        if (!flag.grab) {
          flag.grab = { offset: v.root.position.clone().sub(a.root.position),
            height: v.comY, yaw: v.root.rotation.y };
          v.physicsMode = 'grappled';
          v.backFall = true;
          cue('GRAPPLE_LIFT');
        }
        const grip = flag.grab;
        const turn = phase(liftStart,0.96);
        const delta = grip.yaw + s*0.52;
        const unwind = Math.atan2(Math.sin(delta),Math.cos(delta));
        v.root.rotation.y = grip.yaw - unwind*turn - s*0.24*drive;
        v.tumbleX = -1.37*phase(0.98,1.04) - 0.14*drive;
        v.root.position.copy(a.root.position).addScaledVector(grip.offset,1-lift)
          .addScaledVector(forward, 7.8*lift + 5.0*drive);
        v.comY = THREE.MathUtils.lerp(grip.height,21.95*a.squash.y,lift) - 5.7*drive;
      } else if (settle === 1) finish();
    } else if (type === 'OVERHEAD_HURL') {
      const lift = phase(0.68, 1.04);
      const wind = phase(0, 0.54) - lift;
      const toward = new THREE.Vector3(s, 0, -1.27 * lift).normalize();
      a.facingAngle = Math.atan2(toward.x, toward.z);
      a.setPoseTargets({ pelvisDrop: 0.32 + wind * 1.72, spinePitch: 0.09 * wind - lift * 0.23,
        lHipX: -0.25 - wind * 0.6, rHipX: -0.25 - wind * 0.6,
        lKnee: 0.46 + wind, rKnee: 0.46 + wind,
        lShoulderX: -1.48 - 1.49 * lift, rShoulderX: -1.48 - 1.49 * lift,
        lShoulderZ: 0.18, rShoulderZ: -0.18, lElbow: -0.42, rElbow: -0.42, lFist: 0.25, rFist: 0.25 });
      if (t < 0.68) v.setPoseTargets({spinePitch: -0.15, rShoulderX:-0.82, lShoulderX:-0.82});
      if (t >= 0.68 && t < 2.02) {
        if (!flag.grab) {
          flag.grab = true;
          v.physicsMode = 'grappled';
          cue('GRAPPLE_LIFT');
        }
        v.root.position.copy(a.root.position).addScaledVector(toward, 11.5 - lift * 10.5);
        v.comY = 11.8 + lift * 17.6 + Math.sin(lift * Math.PI) * 2.3;
        v.tumbleZ = s * lift * 1.54;
        v.root.rotation.y = -s * (1 - lift) * Math.PI / 2;
        a.mouthOpen = 0.65;
      } else if (t >= 2.02 && !flag.thrown) {
        flag.thrown = true;
        a.setPoseTargets({ spinePitch: 0.42, lShoulderX: -1.48, rShoulderX: -1.48 });
        // Aim across the corner into the street-facing side of a tower.
        launch(v, s * 29, 6.2, -29, 0.28, -s * 0.3, s * 0.62);
        cue('LAUNCH_WHOOSH',v);
      } else if (t > 2.08) finish();
    } else if (type === 'TAXI_STOMP') {
      const taxi = this.city.vehicles.find(car => car.type === 'taxi' && car.x * s < 0);
      if (t < 0.82) {
        const coil = phase(0, 0.6);
        a.setPoseTargets({ pelvisDrop: 0.5 + coil * 1.58, spinePitch: 0.38, lHipX: -0.92, rHipX: -0.92,
          lKnee: 1.58, rKnee: 1.58, lShoulderX: 0.4, rShoulderX: 0.4, lElbow: -0.42, rElbow: -0.42 });
        a.lookTarget.set(taxi.x,1,taxi.z);
      } else if (!flag.jump) {
        flag.jump = true;
        launch(a,0,17.8,0,0,0,0);
        const { gravity, drag } = flightFor(this.profileKey);
        const footOffset = new THREE.Vector3(-2.35,0,2.11).applyAxisAngle(new THREE.Vector3(0,1,0),a.root.rotation.y);
        const flight = 2 * a.vel.y / gravity;
        const factor = drag / (1 - Math.exp(-drag * flight));
        a.vel.x = (taxi.x - footOffset.x - a.root.position.x) * factor;
        a.vel.z = (taxi.z - footOffset.z - a.root.position.z) * factor;
        a.stomping = true;
        cue('LAUNCH_WHOOSH');
        finish();
      }
    } else if (type === 'BUILDING_HAYMAKER') {
      const corner = a.lookTarget.clone();
      const swing = phase(0.76, 0.47);
      a.setPoseTargets({ spinePitch: 0.12 + 0.17*swing, spineTwist: s*(0.55 - 1.41*swing),
        pelvisDrop: 0.52 + 0.79 * (1-swing) });
      punch = { tag: 'TOWER_PUNCH', side: s, extend: swing - phase(1.37,0.36),
        drive: new THREE.Vector3(-s,0,-1).normalize(), corner };
      if (flag.recoil && t - flag.contactTime > 0.14) {
        launch(a,s*8,5,7,-0.78,0,0);
        finish();
      } else if (t > 1.74) finish();
    } else {
      a.facingAngle = s * Math.PI / 2;
      if (t < 0.78) {
        a.targetPos.x = -s * (15 - phase(0.2,0.58) * 5);
        a.setPoseTargets({ spinePitch: 0.35, pelvisDrop: 1.05, lShoulderX: -0.74, rShoulderX: -0.76 });
      } else if (!flag.jump) {
        flag.jump = true;
        // Time the turn and vertical arc to the closing distance. This keeps
        // denser materials from touching down before the shoulder reaches its mark.
        const { gravity, drag } = flightFor(this.profileKey);
        const run = Math.abs(v.root.position.x - a.root.position.x) - (kick ? 14.5 : 10.2);
        const flight = -Math.log(1 - run*drag/19) / drag;
        launch(a,0,0,0,0,0,0);
        a.vel.y = gravity*flight*0.5 + (kick ? 3.3 : 0.85)/flight;
        a.tumbleVelX = (kick ? -1.59 : 1.02) / flight;
        a.vel.x = s * 19;
        a.flyingKick = kick;
        cue('LAUNCH_WHOOSH');
      }
    }

    if (punch) {
      a.targetPose[punch.side > 0 ? 'rFist' : 'lFist'] = 0.85 + 0.15*punch.extend;
    }

    // ---- STEP BOTH TITANS & DYNAMIC COLLISIONS ----
    const handleDynamicCollision = (...args) => this._emitImpact(...args);

    for (const p of this.puppets) {
      const step = p.footwork.swing;
      p.update(dt, time, this.profileKey, this.city, handleDynamicCollision);
      if (step && !p.footwork.swing && p.physicsMode === 'grounded' && step.lift > 0.75) {
        this.onStep?.(step.foot.anchor, step.lift / 1.6);
      }
    }

    if (slam && act.ready && !act.finished) {
      const weight = phase(0.04,0.59) - phase(release,0.26);
      if (weight > 0) this._supportSlam(act,weight,scoop);
      // Transfer the load once, after the final held pose. Ballistic
      // integration starts next tick to avoid advancing the release twice.
      if (!flag.thrown && t >= release) {
        flag.thrown = true;
        launch(v,s*13.6,-14,0,-0.14,0,-s*0.86);
        cue('LAUNCH_WHOOSH',v);
      }
    }

    if ((kick || type === 'SPEAR_TACKLE') && flag.jump && !act.finished) {
      // Check both sneakers. The leading heel and toe swap places as
      // the body rolls, especially with a shorter, heavier flight.
      let contact = a.chestPivot.localToWorld(new THREE.Vector3(0,3.4,1.55));
      if (kick) {
        const chest = v.chestCore.getWorldPosition(new THREE.Vector3());
        let nearest = Infinity;
        const point = new THREE.Vector3();
        for (const part of a.shoeParts) {
          const vertices = part.geometry.attributes.position;
          for (let i = 0; i < vertices.count; i++) {
            point.fromBufferAttribute(vertices,i).applyMatrix4(part.matrixWorld);
            const gap = point.distanceToSquared(chest);
            if (gap < nearest) {
              nearest = gap;
              contact.copy(point);
            }
          }
        }
      }
      const local = v.chestCore.worldToLocal(contact.clone());
      const surface = v.chestCore.localToWorld(local.clone().setLength(3.55));
      if (local.length() < 3.55 || contact.distanceTo(surface) < (kick ? 0.15 : 2.1)) {
        this._emitImpact(a,surface,'muppet',kick ? 'foot' : 'torso',Math.abs(a.vel.x) + 5,forward,
          kick ? 'DROPKICK_HIT' : 'TACKLE_HIT');
        a.triggerSquash(0.28);
        v.triggerSquash(0.34);
        launch(v,s * 10,11,-4,-0.86,0.13,-s * 0.21);
        a.vel.set(s * (kick ? -6 : 4),3,2);
        a.tumbleVelX = kick ? -0.09 : 0.53;
        finish();
      } else if (a.physicsMode !== 'airborne' || t>2) {
        finish();
      }
    }

    // Evaluate contact after both skeletons are posed. Once a blow connects,
    // continue through that point instead of following the victim into the air.
    if (punch?.extend > 0) {
      const { side, tag, extend, drive, corner } = punch;
      const jab = tag === 'JAB';
      const arm = side > 0 ? 'right' : 'left';
      const hand = a[arm+'HandPivot'];
      const surface = flag[tag] || corner || (jab
        ? v.snout.localToWorld(new THREE.Vector3(-s*0.57, -0.12, 0.82).setLength(1.98))
        : v.jawOuter.localToWorld(new THREE.Vector3(s*0.28, -0.69, 0.67).setLength(2.35)));
      const follow = flag[tag] && !corner ? Math.min(1, (t-flag.contactTime)/0.16) : 0;
      const aim = surface.clone().addScaledVector(drive, -0.74 + 1.22*follow);
      reach(a[arm+'Shoulder'], a[arm+'Elbow'], hand, a.chestPivot.worldToLocal(aim),
        new THREE.Vector3(side * 0.65, -1, -0.18), extend);
      const palm = a[arm+'Palm'];
      const inside = palm.worldToLocal(surface.clone()).length() <= palm.geometry.parameters.radius;
      if (!flag[tag] && inside) {
        flag[tag] = surface;
        flag.contactTime = t;
        const target = corner ? this.city.findNearestBuilding(corner).targetType : 'muppet';
        const result = this._emitImpact(a, surface, target, 'fist', corner ? 19 : jab ? 12 : 23, drive, tag);
        a.triggerSquash(corner ? result.foamSquishStrain : 0.39, arm);
        if (corner) {
          flag.recoil = !result.structuralBroken || result.panesOnly;
        } else if (jab) {
          v.triggerSquash(0.16);
          v.setPoseTargets({ spinePitch: -0.16, spineTwist: s*0.29 });
        } else {
          v.triggerSquash(0.27);
          launch(v, s*9, 17.5, -2.5, -0.62, 0.11, -s*0.19);
          cue('LAUNCH_WHOOSH',v);
        }
      }
    }

    for (const p of this.puppets) {
      p.trackHands(dt);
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

    if (act.finished && grounded && this.puppets.every(p => p.physicsMode === 'grounded')) {
      this.recovery += dt;
      if (this.recovery > (type === 'TAXI_STOMP' ? 0.95 : 0.46)) this._pickNextAction();
    }
  }
}
