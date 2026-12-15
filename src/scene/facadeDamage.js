import * as THREE from 'three';
import { TARGET_THRESHOLDS } from '../physics/muppetPhysics.js';

const block = new THREE.BoxGeometry();
// Flatten toward a vertex so the shards keep a triangular silhouette.
const splinter = new THREE.TetrahedronGeometry(1).rotateX(Math.PI/4).rotateY(-Math.atan(1/Math.SQRT2));
const stone = new THREE.IcosahedronGeometry(0.65);
const surface = new THREE.MeshStandardMaterial({ roughness: 0.79 });
const glass = new THREE.MeshStandardMaterial({
  roughness: 0.09, metalness: 0.44, emissive: 0x477d9c, envMapIntensity: 1.8,
});
const { clamp } = THREE.MathUtils;

// BoxGeometry's four wall groups, in local coordinates facing out of the wall.
const sides = [[0, Math.PI/2], [1, -Math.PI/2], [4, 0], [5, Math.PI]];
const up = new THREE.Vector3(0,1,0);

// Batch the exposed structure by shape. Rebuild only when a hit changes the opening.
function interior(group, spec, cells, rows, cols) {
  const { w, d, h, style } = spec;
  const masonry = style === 'masonry';
  const floor = (h - 4.8) / rows;
  const batches = new Map();
  const part = new THREE.Object3D();
  const wall = new THREE.Matrix4();
  function add(shape, color, x,y,z, width,height,depth, roll=0, pitch=0, yaw=0) {
    part.position.set(x,y,z);
    part.scale.set(width,height,depth);
    part.rotation.set(pitch,yaw,roll);
    part.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape).push({ matrix:part.matrix.clone().premultiply(wall), color });
  }

  // Leave a shadowed service core behind the offices. Recess the exposed
  // slab edges on floors where the frame itself has been torn away.
  add(block, 0x111218, 0,(h+4.8)/2,0, w-9,h-4.8,d-9);
  const torn = new Set(cells.filter(c => c.deep).map(c => c.row));
  for (let row=0; row<=rows; row++) {
    const inset = torn.has(row) || torn.has(row-1) ? 6.5 : 0.42;
    add(block, 0x363236, 0,h-row*floor,0, w-inset,0.32,d-inset);
  }

  for (const [i,c] of cells.entries()) {
    const { col,row,width,angle,depth,deep,broken,paneOnly } = c;
    wall.makeRotationY(angle);
    const x = (col+0.5-cols/2)*width;
    const y = h-(row+1)*floor;
    const z = depth/2;
    // Keep the same ragged edges when a later blow opens neighboring bays.
    let seed = c.start + 31;
    const rand = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
    if (!deep) {
      if (!masonry || (row+1)%3 === 0) {
        add(block, masonry ? 0x947f71 : 0x1b2836, x,y,z, width,masonry ? 0.36 : 0.13,0.45);
      }
      if (!masonry && col > 0) add(block,0x1b2836, x-width/2,y+floor/2,z, 0.12,floor,0.32);
    }
    if (!broken) continue;

    // Break up the straight edge left where an intact bay meets the opening.
    for (const side of [-1,1]) {
      if (paneOnly || col+side<0 || col+side>=cols || cells[i+side].broken) continue;
      const edge = x + side*width/2;
      for (let j=0; j<6; j++) {
        const size = 0.18 + rand()*0.74;
        const height = y + floor*(j+rand())/6;
        if (masonry) {
          add(stone,0x906c58, edge,height,z-0.18, size,size*1.35,size,rand(),rand());
        } else {
          add(splinter,0x91d6f1, edge,height,z, size*0.5,size,0.09,side*Math.PI/2+rand()-0.5);
        }
      }
    }
    if (c.caved) continue;
    // Attach the rubble and hanging frame to the same tilted slab.
    const lip = deep ? 0.6 + rand()*2.5 : 0.05;
    const roll = deep ? (rand()-0.5)*0.4 : 0;
    add(block, deep ? 0x726461 : 0x494c56, x,y,z-2-lip/2, width,0.36,4-lip,roll);
    if (col%2 === 0) add(block,0x363138, x,y+floor/2,z-3.2, 0.42,floor,0.42);
    if (rand() < 0.33) add(block,0xffc071, x,y-0.23,z-3.5, width*0.59,0.09,0.23,roll);
    if (deep || (!paneOnly && rand() < 0.42)) {
      const length = floor*(0.29+rand()*0.62);
      const tilt = (rand()-0.5)*1.7;
      const pitch = -rand()*0.65;
      const drop = length/2*Math.cos(tilt);
      add(block,rand()<0.5 ? 0x786260 : 0x25232b, x+length/2*Math.sin(tilt),y-drop*Math.cos(pitch),z-lip-drop*Math.sin(pitch),
        0.12,length,0.16,tilt,pitch);
    }

    // Chipped masonry and sharp remnants of panes still in the frames.
    for (let j=0; j<6; j++) {
      const top = paneOnly ? j%2 : 0;
      const size = 0.14+rand()**2*(deep ? 0.95 : 1.28);
      const px = x + (rand()-0.5)*width*(paneOnly ? 0.56 : 0.95);
      const py = y + (paneOnly ? (0.2+top*0.6)*floor : (px-x)*Math.tan(roll));
      if (masonry && !paneOnly) {
        add(stone,rand()<0.5 ? 0xa18b7a : 0x6b4337, px,py,z-lip, size*1.6,size,size*1.5,rand()*3,rand());
      } else {
        const direction = paneOnly ? top : j%2;
        add(splinter,rand()<0.5 ? 0x82bada : 0xe1faff, px,py,z-lip, size*0.43,size*0.85,0.07,
          direction*Math.PI+rand()-0.5,rand()*0.35);
      }
    }
  }
  for (const [shape, parts] of batches) {
    const mesh = new THREE.InstancedMesh(shape, shape === splinter ? glass : surface, parts.length);
    parts.forEach(({matrix,color},i) => {
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new THREE.Color(color));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);
  }
}

export class FacadeDamage {
  constructor(spec, shaft, { bars, sign }) {
    this.spec = spec;
    this.shaft = shaft;
    this.intact = shaft.geometry;
    this.bars = bars;
    this.sign = sign;
    this.mount = sign?.position.clone();
    this.interior = new THREE.Group();
    shaft.parent.add(this.interior);
    this.cells = [];
    this.cracks = 0;
    this.fallTime = null;
  }

  // Match the original texture repeats. A masonry bay needs a border
  // around its pane so the sill, lintel and piers can survive a glass hit.
  subdivide() {
    const { w,d,h,style } = this.spec;
    const repeat = this.shaft.material[0].map.repeat;
    const cols = this.cols = repeat.x * (style === 'glass' ? 8 : 6);
    const rows = this.rows = repeat.y * (style === 'glass' ? 16 : 12);
    const height = (h-4.8)/rows;
    const n = this.segments = style === 'masonry' ? 5 : 1;
    const geometry = new THREE.BoxGeometry(w,h-4.8,d,cols*n,rows*n,cols*n);
    this.shaft.geometry = geometry;
    for (const [face,angle] of sides) {
      const width = (face<2 ? d : w)/cols;
      const depth = face<2 ? w : d;
      const normal = new THREE.Vector3(0,0,1).applyAxisAngle(up,angle);
      for (let row=0; row<rows; row++) {
        for (let col=0; col<cols; col++) {
          const start = geometry.groups[face].start + (row*cols*n+col)*n*6;
          const center = new THREE.Vector3((col+0.5-cols/2)*width, h-(row+0.5)*height, depth/2);
          center.applyAxisAngle(up,angle);
          this.cells.push({ center, normal, width, height, depth, angle, row, col, start, load:0, broken:false, deep:false });
        }
      }
    }
  }

  openBay(c, paneOnly) {
    // Degenerate the missing triangles, preserving adjacent UVs and groups.
    const indices = this.shaft.geometry.index.array;
    const border = paneOnly ? 1 : 0;
    const n = this.segments;
    for (let i=border; i<n-border; i++) {
      const offset = c.start + (i*this.cols*n + border)*6;
      indices.fill(indices[offset],offset,offset+(n-2*border)*6);
    }
    c.broken = true;
    c.paneOnly = paneOnly;
  }

  strike(point, result) {
    if (!this.cells.length) this.subdivide();
    const concrete = result.outcomeCode === 'CONCRETE_SHATTER';
    const frame = TARGET_THRESHOLDS.concreteFacade;
    const structural = concrete || result.peakStressKPa >= frame.crackStressKPa;
    if (concrete) this.cracks++;
    const collapse = concrete && this.cracks === 4;
    const power = Math.min(1,Math.sqrt(result.kineticEnergyKJ/45000));
    const radius = (6.5 + 4.5*power + (result.bodyPart === 'torso' ? 2.3 : 0)) * (0.6 + 0.4*result.damageLevel);
    const paneOnly = this.spec.style === 'masonry' && !concrete;
    let changed = false;
    const fresh = [], affected = [], slabs = [];
    for (const c of this.cells) {
      const { x,y,z } = c.center;
      // Distance in 3D carries a corner hit onto both adjacent walls.
      const lateral = Math.hypot(x-point.x,z-point.z) / radius;
      const r = Math.hypot(lateral,(y-point.y)*1.08/radius);
      const edge = 1 + 0.13*Math.sin(c.start*13.47);
      const failed = collapse && y <= point.y+radius && lateral < 1.32;
      if (r > 1.65 && !failed) continue;
      // Fatigue at the rim lets subsequent impacts widen the same breach.
      c.load += (edge/Math.max(0.5,r))**3;
      if (c.load < 1 && !failed) continue;
      if (!c.broken || (c.paneOnly && concrete)) {
        if (!c.broken) fresh.push(c);
        this.openBay(c, paneOnly);
        changed = true;
      }
      if (structural && !c.deep && (c.load > 1.7 || failed)) {
        c.deep = true;
        changed = true;
      }
      // A direct crushing hit shears off the outer slab. After four
      // concrete failures the unsupported floors below give way as well.
      if (!c.caved && ((result.peakStressKPa >= frame.yieldStressKPa && r < 0.52)
        || (failed && lateral < 0.85))) {
        c.caved = true;
        slabs.push(c);
        changed = true;
      }
      affected.push(c);
    }
    if (changed) {
      this.bars.visible = false;
      this.shaft.geometry.index.needsUpdate = true;
      this.clearInterior();
      interior(this.interior,this.spec,this.cells,this.rows,this.cols);
    }
    if (this.sign && this.fallTime === null && structural && point.distanceTo(this.mount) < radius+5) {
      this.fallTime = 0;
    }
    return { fresh, affected, slabs, collapse, structural };
  }

  update(dt) {
    if (this.fallTime === null || this.fallTime >= 1.5) return;
    this.fallTime += dt;
    const t = clamp(this.fallTime/1.5,0,1);
    const sign = this.sign;
    const side = Math.sign(this.mount.x);
    sign.rotation.z = side * t * Math.PI/2;
    sign.position.x = this.mount.x + side*6.3*t;
    sign.position.y = Math.max(13-12*t*t, 6.75*Math.cos(t*Math.PI/2)+1.15);
  }

  clearInterior() {
    for (const part of this.interior.children) part.dispose();
    this.interior.clear();
  }

  reset() {
    if (!this.cells.length) return;
    this.clearInterior();
    this.shaft.geometry.dispose();
    this.shaft.geometry = this.intact;
    this.bars.visible = true;
    this.cells.length = 0;
    this.cracks = 0;
    this.fallTime = null;
    if (this.sign) {
      this.sign.position.copy(this.mount);
      this.sign.rotation.z = 0;
    }
  }
}

// Three fixed-size batches for the whole intersection. Keep the largest pieces
// where they land until later impacts recycle them or the user resets the city.
export class FacadeDebris {
  constructor(group) {
    this.batches = new Map();
    for (const [shape, limit] of [[splinter,260],[stone,144],[block,48]]) {
      const mesh = new THREE.InstancedMesh(shape,shape === splinter ? glass : surface,limit);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.layers.set(1);
      mesh.count = 0;
      group.add(mesh);
      this.batches.set(shape,{ mesh, limit, pieces:[] });
    }
    this.part = new THREE.Object3D();
  }

  burst(origin, {fresh, affected, slabs, structural}) {
    const panels = fresh.length ? fresh : affected;
    if (!panels.length) return;
    const count = fresh.length ? Math.min(224,64 + fresh.length*4) : 42;
    const rand = Math.random;
    for (let i=0; i<count+slabs.length; i++) {
      const slab = i >= count;
      const c = slab ? slabs[i-count] : panels[i%panels.length];
      const normal = c.normal;
      let shape = splinter;
      if (slab || (structural && i%8 === 0)) shape = block;
      else if (structural && i%3 !== 0) shape = stone;
      const size = (0.14 + rand()**2*1.24) * (fresh.length ? 1 : 0.52);
      const across = slab ? 0 : (rand()-0.5)*c.width*(c.paneOnly ? 0.6 : 1);
      const position = c.center.clone().add(origin).addScaledVector(normal,0.4+rand()*0.6);
      position.x += across*normal.z;
      position.z -= across*normal.x;
      position.y += slab ? -c.height/2 : (rand()-0.5)*(c.paneOnly ? 1.9 : 2.8);
      const speed = (2+rand()*12)/(0.8+size*0.45);
      const velocity = normal.clone().applyAxisAngle(up,(rand()-0.5)*2.4).multiplyScalar(speed);
      velocity.y = rand()*11-2.5;
      const scale = new THREE.Vector3(size,size*(0.5+rand()),size);
      let color;
      if (slab) {
        scale.set(c.width*0.86,0.36,1.6+rand());
        color = 0x8c7e73;
        velocity.multiplyScalar(0.48);
        velocity.y = -rand()*4;
      } else if (shape === block) {
        scale.set(size*2.9,size*0.21,size*0.32);
        color = 0x49434a;
      } else if (shape === stone) {
        scale.y *= 0.42+0.43*rand();
        scale.x *= 1+0.55*rand();
        color = [0xada69a,0x835646,0xd2b99f,0x6d6661][i%4];
      } else {
        scale.x *= 0.57;
        scale.z *= 0.035;
        color = [0xc6f4ff,0x569bca,0x96dafa,0xffffff][i%4];
      }
      const batch = this.batches.get(shape);
      batch.sleeping = false;
      if (batch.pieces.length === batch.limit) batch.pieces.shift();
      batch.pieces.push({ position,velocity,scale,color:new THREE.Color(color),
        spin:slab ? rand()*2+1 : rand()*8+3,age:-0.48*rand()**3,
        life:slab || (size>1 && rand()<0.4) ? Infinity : 5+rand()*4 });
    }
  }

  update(dt) {
    const part = this.part;
    for (const [shape,batch] of this.batches) {
      const { mesh,pieces } = batch;
      if (!pieces.length || batch.sleeping) continue;
      batch.sleeping = true;
      let alive = 0;
      mesh.count = 0;
      for (const p of pieces) {
        p.age += dt;
        if (p.age >= p.life) continue;
        pieces[alive++] = p;
        if (!p.settled || p.life !== Infinity) batch.sleeping = false;
        if (p.age < 0) continue;
        const { velocity:v,position,scale } = p;
        if (!p.settled) {
          v.multiplyScalar(Math.exp(-(shape === splinter ? 0.48 : 0.14)*dt));
          v.y -= 14*dt;
          position.addScaledVector(v,dt);
          const sidewalk = Math.abs(position.x)>16 && Math.abs(position.z)>16;
          const ground = (sidewalk ? 0.18 : 0.02) + (shape === splinter ? scale.z : scale.y*0.5);
          if (position.y < ground) {
            position.y = ground;
            v.multiplyScalar(0.52);
            v.y *= -0.43;
            p.settled = v.y < 1.3;
          }
        }
        const spin = p.age*p.spin;
        part.rotation.set(p.settled ? (shape === splinter ? Math.PI/2 : 0) : spin,
          p.settled ? p.spin : spin*0.64, p.settled ? 0 : spin*0.31);
        part.position.copy(position);
        part.scale.copy(scale).multiplyScalar(Math.min(1,p.life-p.age));
        part.updateMatrix();
        mesh.setMatrixAt(mesh.count,part.matrix);
        mesh.setColorAt(mesh.count++,p.color);
      }
      pieces.length = alive;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  reset() {
    for (const {mesh,pieces} of this.batches.values()) mesh.count = pieces.length = 0;
  }
}
