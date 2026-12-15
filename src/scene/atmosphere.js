import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

function cloudMap() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#fff');
  g.addColorStop(0.38,'#ffffff88');
  g.addColorStop(1,'#ffffff00');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,128,128);
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 350; i++) {
    const x = Math.random()*128, y = Math.random()*128;
    const shade = ctx.createRadialGradient(x,y,0,x,y,Math.random()*15+4);
    shade.addColorStop(0,'#422a2655');
    shade.addColorStop(1,'#ffffff00');
    ctx.fillStyle = shade;
    ctx.fillRect(x-20,y-20,40,40);
  }
  return new THREE.CanvasTexture(c);
}

// A low-resolution planar pass under the street markings. Break up the
// reflected light along the viewing direction to suggest damp asphalt.
export function wetStreet(group) {
  const mirror = new Reflector(new THREE.PlaneGeometry(110,110), {
    textureWidth: 512, textureHeight: 320, clipBias: 0.002, multisample: 0,
  });
  mirror.rotation.x = -Math.PI/2;
  mirror.position.y = 0.018;
  const m = mirror.material;
  m.transparent = true;
  m.depthWrite = false;
  m.uniforms.wet = {value:0.28};
  m.vertexShader = `
    uniform mat4 textureMatrix;
    varying vec2 street;
    varying vec4 vUv;
    void main(){
      street = position.xy;
      vUv = textureMatrix * vec4(position,1.);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`;
  m.fragmentShader = `
    uniform sampler2D tDiffuse;
    uniform float wet;
    varying vec4 vUv;
    varying vec2 street;
    float random(vec2 p) { return fract(52.982 * fract(dot(p,vec2(0.06711,0.00584)))); }
    void main(){
      vec2 uv = vUv.xy / vUv.w;
      float grain = random(floor(street*vec2(7.,18.)));
      float ripple = random(floor(street*vec2(2.,12.)));
      uv.y += 0.033*(grain-0.5) + 0.025*(ripple-0.5);
      uv.x += 0.003*(grain-0.5);
      vec3 col = texture2D(tDiffuse,uv).rgb;
      col += texture2D(tDiffuse,uv + vec2(0.,0.017)).rgb;
      col += texture2D(tDiffuse,uv - vec2(0.,0.017)).rgb;
      float mask = 0.62 + 0.24*sin(street.x*2.+sin(street.y*4.)) + grain*0.23;
      gl_FragColor = vec4(col/3.,mask*wet);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  group.add(mirror);
  return m.uniforms.wet;
}

export function facadeDetails(group, spec) {
  const {w,d,h,x,z,style,shop} = spec;
  const masonry = style === 'masonry';
  const material = new THREE.MeshStandardMaterial({color:masonry ? 0x947f71 : 0x1b2836, roughness:0.65});
  const rows = Math.round(h/(masonry ? 39 : 52)) * (masonry ? 12 : 16);
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(),material,rows+1+18);
  const dummy = new THREE.Object3D();
  let count = 0;
  function bar(cx,cy,cz,sx,sy,sz) {
    dummy.position.set(cx,cy,cz);
    dummy.scale.set(sx,sy,sz);
    dummy.updateMatrix();
    bars.setMatrixAt(count++,dummy.matrix);
  }
  for (let i = 0; i <= rows; i += masonry ? 3 : 1) {
    bar(0,4.8+(h-4.8)*i/rows,0,w+0.45,masonry ? 0.36 : 0.13,d+0.45);
  }
  if (!masonry) {
    for (let i = 1; i < 8; i++) {
      bar((i/8-0.5)*w,h/2+2.4,0,0.12,h-4.8,d+0.32);
      bar(0,h/2+2.4,(i/8-0.5)*d,w+0.32,h-4.8,0.12);
    }
  }
  bars.count = count;
  group.add(bars);
  if (!shop) return { bars };
  const letters = masonry ? 'HOTEL' : 'METRO';
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 768;
  const ctx = c.getContext('2d');
  ctx.fillStyle = masonry ? '#610e16' : '#073048';
  ctx.fillRect(0,0,c.width,c.height);
  ctx.strokeStyle = ctx.shadowColor = masonry ? '#ff341e' : '#00abed';
  ctx.shadowBlur = 16;
  ctx.lineWidth = 5;
  ctx.strokeRect(7,7,114,754);
  ctx.font = 'bold 106px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = masonry ? '#ffbea0' : '#95eaff';
  for (let i = 0; i < letters.length; i++) ctx.fillText(letters[i],64,148+134*i);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const light = new THREE.MeshBasicMaterial({map:tex,color:new THREE.Color(3,3,3)});
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.25,13.5,0.65),[material,material,material,material,light,light]);
  sign.position.set(-Math.sign(x)*(w/2+1.15),13,-Math.sign(z)*(d/2-3));
  group.add(sign);
  return { bars, sign };
}

export class Atmosphere {
  constructor(scene, city, puppets) {
    this.cloud = cloudMap();
    this.dust = [];
    this.waves = [];
    this.city = city;
    this.puppets = puppets;
    const shadow = (root,w,d) => {
      const mat = new THREE.MeshBasicMaterial({ map:this.cloud, transparent:true, color:0x03050b, depthWrite:false });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w,d),mat);
      plane.rotation.x = -Math.PI/2;
      plane.position.y = 0.036;
      plane.renderOrder = 1;
      root.add(plane);
      return plane;
    };
    this.shadows = puppets.map(p => shadow(p.root,18,15));
    for (const v of city.vehicles) shadow(v.root,5,v.radius*3.4);
    for (let i = 0; i < 64; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map:this.cloud,depthWrite:false,transparent:true,
      }));
      sprite.visible = false;
      scene.add(sprite);
      this.dust.push({ sprite, vel:new THREE.Vector3() });
    }
    this.next = 0;
  }

  burst(pos, result) {
    const ground = pos.y < 3;
    const concrete = result.outcomeCode === 'CONCRETE_SHATTER';
    const shatter = concrete || result.outcomeCode === 'GLASS_SHATTER';
    const strength = result.visualSpectacle * (result.structuralBroken ? 1.4 : 1);
    if (ground) this.waves.push({ pos:pos.clone(), radius:0, strength });
    const count = shatter ? (concrete ? 38 : 25) : ground ? 24 : 12;
    for (let i = 0; i < count; i++) {
      const p = this.dust[this.next++ % this.dust.length];
      const a = i * 2.4;
      const speed = (6 + Math.random()*12) * strength;
      p.age = 0;
      p.life = 1.1 + Math.random()*1.6;
      p.size = (3 + Math.random()*5) * strength;
      p.opacity = ground ? 0.65 : 0.35;
      p.vel.set(Math.sin(a)*speed,Math.random()*4+0.5,Math.cos(a)*speed);
      p.sprite.position.copy(pos).addScaledVector(p.vel,0.08);
      if (ground) p.sprite.position.y = 0.5;
      p.sprite.material.color.setHex(this.city.rainPoints.visible ? 0xadcde0 : ground ? 0xbda79b : 0xffdaaa);
      if (shatter) {
        // Spread dust through the damaged stories. Heavy grit hangs around
        // the break longer than the fine mist from the glass.
        p.sprite.position.y += (Math.random()-0.5)*(result.bodyPart === 'torso' ? 14 : 9);
        p.vel.y -= 4;
        p.life *= concrete ? 1.85 : 1.15;
        p.opacity = concrete ? 0.49 : 0.27;
        p.sprite.material.color.setHex(concrete ? 0xcfb89e : 0xb5e3ff);
      }
      p.sprite.material.rotation = a;
      p.sprite.visible = true;
    }
  }

  reset() {
    for (const p of this.dust) p.sprite.visible = false;
    this.waves.length = 0;
  }

  update(dt) {
    this.shadows.forEach((mesh,i) => {
      const height = Math.max(0,this.puppets[i].comY - 12);
      mesh.material.opacity = 0.9/(1 + height * 0.22);
      mesh.scale.setScalar(1 + height * 0.05);
    });
    for (const p of this.dust) {
      if (!p.sprite.visible) continue;
      p.age += dt;
      const u = p.age / p.life;
      if (u >= 1) { p.sprite.visible = false; continue; }
      p.vel.multiplyScalar(Math.exp(-dt*1.9));
      p.sprite.position.addScaledVector(p.vel,dt);
      p.sprite.position.y += dt * 0.45;
      p.sprite.material.rotation += dt * 0.55;
      p.sprite.material.opacity = p.opacity * (1-u)**2;
      p.sprite.scale.setScalar(p.size * (0.28 + Math.sqrt(u)*1.8));
    }
    // A travelling pressure wave rocks each car as it reaches its suspension.
    for (const wave of this.waves) {
      const prev = wave.radius;
      wave.radius += dt*34;
      for (const car of this.city.vehicles) {
        const dist = Math.hypot(car.x-wave.pos.x,car.z-wave.pos.z);
        if (dist <= prev || dist > wave.radius) continue;
        const impulse = wave.strength * Math.max(0,1-dist/24);
        car.suspVel += impulse*3.4;
        car.rollVel += Math.sign(car.x-wave.pos.x)*impulse*1.4;
      }
    }
    this.waves = this.waves.filter(w => w.radius < 24);
  }
}
