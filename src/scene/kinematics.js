import * as THREE from 'three';

const up = new THREE.Vector3(0, 1, 0);
const direction = new THREE.Vector3(), joint = new THREE.Vector3(), axis = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Target and bend direction are in the upper joint's parent space. Clamp
// reach instead of scaling bones, including at full extension.
export function reach(upper, hinge, end, target, bend, weight = 1) {
  const a = hinge.position.length(), b = end.position.length();
  direction.subVectors(target, upper.position);
  const distance = THREE.MathUtils.clamp(direction.length(), Math.abs(a-b)+0.001, a+b-0.001);
  direction.normalize();
  const along = (a*a - b*b + distance*distance) / (2*distance);
  joint.copy(bend).addScaledVector(direction, -bend.dot(direction)).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, a*a - along*along))).addScaledVector(direction, along);
  rotation.setFromUnitVectors(axis.copy(hinge.position).normalize(), joint.clone().normalize());
  upper.quaternion.slerp(rotation, weight);
  direction.multiplyScalar(distance).sub(joint).normalize().applyQuaternion(rotation.invert());
  rotation.setFromUnitVectors(axis.copy(end.position).normalize(), direction);
  hinge.quaternion.slerp(rotation, weight);
}

function stance(p, foot, yaw) {
  return foot.desired.set(foot.side * 2.35, 0, -foot.side * 1.05)
    .applyAxisAngle(up, yaw).add(p.root.position);
}

// A step owns one shoe from lift to touchdown. Its partner keeps its exact
// world position and heading even when the pelvis turns or the foam compresses.
export class Footwork {
  constructor(p) {
    this.feet = ['left', 'right'].map((name, i) => ({
      side: 2*i-1, hip: p[name+'Hip'], knee: p[name+'Knee'], ankle: p[name+'Ankle'],
      desired: new THREE.Vector3(), anchor: new THREE.Vector3(), local: new THREE.Vector3(),
      bend: new THREE.Vector3((2*i-1)*0.23, 0, 1)
    }));
    this.reset();
  }

  reset() {
    this.active = false;
    this.swing = null;
    this.settle = 0;
    this.lean = 0;
  }

  advance(p, dt) {
    const yaw = p.root.rotation.y;
    const turn = wrap(p.facingAngle - yaw);
    const speed = p.vel.length();
    this.settle *= Math.exp(-dt * 8);
    for (const foot of this.feet) {
      stance(p, foot, yaw);
      if (!this.active) {
        foot.anchor.copy(foot.desired);
        foot.yaw = yaw;
      }
      foot.error = foot.desired.distanceTo(foot.anchor) + Math.abs(wrap(yaw-foot.yaw));
    }
    this.active = true;
    if (!this.swing) {
      const [left, right] = this.feet;
      const foot = left.error > right.error ? left : right;
      if (foot.error > (speed > 3 ? 0.75 : 1.18)) {
        const duration = THREE.MathUtils.lerp(0.46, 0.34, Math.min(speed / 9, 1));
        const heading = yaw + THREE.MathUtils.clamp(turn, -0.72, 0.72);
        const lead = p.targetPos.clone().sub(p.root.position).clampLength(0, speed * duration * 1.52);
        const to = stance(p, foot, heading).clone().add(lead);
        this.swing = { foot, from: foot.anchor.clone(), to, start: foot.yaw,
          angle: wrap(heading-foot.yaw), duration, time: 0, lift: Math.min(1.6, 0.28 + foot.anchor.distanceTo(to)*0.19) };
      }
    }
    let lean = 0;
    if (this.swing) {
      const step = this.swing;
      const u = Math.min(1, (step.time += dt) / step.duration);
      const f = u*u*(3-2*u);
      step.foot.anchor.lerpVectors(step.from, step.to, f);
      step.foot.anchor.y = 16*u*u*(1-u)*(1-u)*step.lift;
      step.foot.yaw = step.start + f * step.angle;
      lean = -step.foot.side * step.foot.anchor.y * 0.26;
      if (u === 1) {
        this.settle = step.lift * 0.26;
        this.swing = null;
      }
    }
    this.lean += (lean-this.lean)*Math.min(1,dt*9);
  }

  plant(p) {
    const pelvis = p.pelvisPivot;
    pelvis.position.x = this.lean;
    pelvis.position.y -= this.settle;
    for (const foot of this.feet) {
      foot.local.copy(foot.anchor);
      foot.local.y += 1.5; // ankle to underside of sneaker
      p.modelOffset.worldToLocal(foot.local);
      const hip = foot.hip.position;
      const dx = foot.local.x - hip.x - pelvis.position.x, dz = foot.local.z - hip.z;
      const vertical = Math.sqrt(Math.max(0, 9.09**2 - dx*dx - dz*dz));
      pelvis.position.y = Math.min(pelvis.position.y, foot.local.y - hip.y + vertical);
    }
    for (const { hip, knee, ankle, local, yaw, bend } of this.feet) {
      local.sub(pelvis.position).applyAxisAngle(up, -pelvis.rotation.y);
      reach(hip, knee, ankle, local, bend);
      ankle.quaternion.multiplyQuaternions(hip.quaternion, knee.quaternion).invert()
        .multiply(rotation.setFromAxisAngle(up, yaw - p.root.rotation.y - pelvis.rotation.y));
      ankle.scale.set(1/p.squash.x, 1/p.squash.y, 1/p.squash.z);
    }
  }
}
