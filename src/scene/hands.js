import * as THREE from 'three';

const steps = 16, sides = 14, cap = 5;
const poses = 5;
const V = THREE.Vector3;

// Sweep a padded fingertip along each knuckle arc. All poses share ring
// indices so the GPU can interpolate both the shape and its lighting.
function digit(path, reference, radius, positions, normals, uv, indices) {
  const centre = new V(), tangent = new V(), across = new V(), up = new V();
  const normal = new V();
  for (let ring = -cap; ring <= steps + cap; ring++) {
    const t = THREE.MathUtils.clamp(ring / steps, 0, 1);
    path.getPoint(t, centre);
    path.getTangent(t, tangent);
    up.crossVectors(tangent, reference).normalize();
    across.crossVectors(up, tangent);
    const angle = (ring - t*steps) * Math.PI / (2*cap);
    const width = radius * (1 - 0.13*t);
    for (let j = 0; j <= sides; j++) {
      const a = j * 2 * Math.PI / sides;
      normal.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
        .multiplyScalar(Math.cos(angle)).addScaledVector(tangent, Math.sin(angle));
      if (indices) {
        uv.push(j/sides, (ring+cap)/(steps+2*cap));
        if (ring < steps + cap && j < sides) {
          const i = positions.length/3, k = i + sides + 1;
          indices.push(i,i+1,k, k,i+1,k+1);
        }
      }
      normals.push(normal.x,normal.y,normal.z);
      positions.push(centre.x + width*normal.x, centre.y + width*normal.y, centre.z + width*normal.z);
    }
  }
}

function fingerPath(index, curl, outer) {
  const points = [];
  const length = index === 0 ? 1.87 : outer ? 1.62 : 1.78;
  const point = new V(index*0.73, index === 0 ? -0.84 : -0.74, -0.24);
  points.push(point.clone());
  // Integrate the changing direction along a fixed length. As the grip
  // tightens the fingertips come back towards the palm, never through it.
  for (let i = 0; i < steps; i++) {
    const t = (i+0.5)/steps;
    const bend = 0.08 + 0.32*t + curl*(0.23 + 2.88*t + (outer ? 0.06 : 0));
    const spread = index * (0.14 - 0.16*curl);
    point.addScaledVector(new V(spread,-Math.cos(bend),Math.sin(bend)).normalize(), length/steps);
    points.push(point.clone());
  }
  return new THREE.CatmullRomCurve3(points);
}

function thumbPath(side, curl) {
  const point = (x,y,z) => new V(side*x,y,z);
  return new THREE.CubicBezierCurve3(
    point(0.76,0.12,0.3),
    point(1.31,0.03,0.47+0.44*curl),
    point(1.63-0.68*curl,-0.6,0.66+0.7*curl),
    point(1.62-1.65*curl,-1.05+0.2*curl,0.76+0.63*curl)
  );
}

export function buildFingers(side, material) {
  const geometry = new THREE.BufferGeometry();
  const uv = [], indices = [];
  geometry.morphAttributes.position = [];
  geometry.morphAttributes.normal = [];
  for (let pose = 0; pose < poses; pose++) {
    const curl = pose/(poses-1);
    const positions = [], normals = [];
    const data = [positions, normals, uv, pose === 0 ? indices : null];
    for (let index = -1; index <= 1; index++) {
      // Palms face +Z, so the thumb is on the arm side and the pinky opposite.
      const outer = index === -side;
      digit(fingerPath(index,curl,outer), new V(1,0,0), outer ? 0.405 : 0.43, ...data);
    }
    digit(thumbPath(side,curl), new V(0,1,0), 0.46, ...data);
    for (const [name, values] of [['position',positions],['normal',normals]]) {
      const attribute = new THREE.Float32BufferAttribute(values,3);
      if (pose === 0) geometry.setAttribute(name,attribute);
      else geometry.morphAttributes[name].push(attribute);
    }
  }
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry,material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function setGrip(mesh, grip) {
  const pose = THREE.MathUtils.clamp(grip,0,1)*(poses-1);
  const weights = mesh.morphTargetInfluences;
  for (let i = 0; i < weights.length; i++) weights[i] = Math.max(0,1-Math.abs(pose-(i+1)));
}
