import * as THREE from 'three';

// Tapered ribbons rooted on the animated surface. Neighbouring strands follow
// the same comb direction, but vary in length, tint and curl.
export function fleecePile(mesh, material, count, length, { mane = false, includeRoot } = {}) {
  const { position, normal } = mesh.geometry.attributes;
  const index = mesh.geometry.index;
  const root = new THREE.Vector3(), n = root.clone(), tip = root.clone();
  const positions = [], colors = [], normals = [], indices = [];
  const source = new THREE.Vector3();
  const sample = (attribute, face, u, v, target) => {
    target.fromBufferAttribute(attribute, index.getX(face)).multiplyScalar(1 - u - v);
    target.addScaledVector(source.fromBufferAttribute(attribute,index.getX(face + 1)),u);
    target.addScaledVector(source.fromBufferAttribute(attribute,index.getX(face + 2)),v);
  };
  const vertex = (x,y,z,light) => {
    positions.push(x,y,z);
    normals.push(n.x,n.y,n.z);
    colors.push(light,light,light);
  };
  for (let i = 0; i < count; i++) {
    const face = Math.floor(Math.random() * index.count / 3) * 3;
    let u = Math.random(), v = Math.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    sample(position,face,u,v,root);
    if (includeRoot && !includeRoot(root)) continue;
    sample(normal,face,u,v,n);
    n.normalize();
    if (mane && (n.y < -0.27 || (n.z > 0.46 && n.y < 0.68))) continue;
    const l = length * (0.42 + 0.68 * Math.random());
    const width = (mane ? 0.047 : 0.032) * (0.4 + Math.random());
    const angle = Math.random() * Math.PI * 2;
    const dx = width * Math.cos(angle), dz = width * Math.sin(angle);
    const dy = width * (Math.random() * 2 - 1);
    const wave = Math.sin(root.x * 5 + root.z * 3 + root.y * 4);
    const shade = 0.64 + Math.random() * 0.95;
    root.addScaledVector(n,-0.036);
    tip.copy(root).addScaledVector(n,l);
    tip.x += l * (wave * 0.27 + Math.random() * 0.3 - 0.08);
    tip.z -= l * (mane ? 0.48 : 0.13);
    const base = positions.length / 3;
    vertex(root.x - dx,root.y - dy,root.z - dz,0.32 * shade);
    vertex(root.x + dx,root.y + dy,root.z + dz,0.32 * shade);
    const mx = (root.x + tip.x) / 2, my = (root.y + tip.y) / 2, mz = (root.z + tip.z) / 2;
    vertex(mx - dx,my - dy,mz - dz,shade);
    vertex(mx + dx,my + dy,mz + dz,shade);
    vertex(tip.x,tip.y - l * (mane ? 0.36 : 0.48),tip.z,shade * 1.5);
    indices.push(base,base+1,base+2,base+1,base+3,base+2,base+2,base+3,base+4);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name,data] of Object.entries({position:positions, normal:normals, color:colors})) {
    geometry.setAttribute(name,new THREE.Float32BufferAttribute(data,3));
  }
  geometry.setIndex(indices);
  const pile = new THREE.Mesh(geometry,material);
  pile.layers.set(1);
  pile.receiveShadow = true;
  mesh.add(pile);
}

export function pileMaterial(color) {
  const mat = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, vertexColors:true });
  mat.onBeforeCompile = shader => {
    // Both sides of a strand take the lighting normal of the underlying fleece.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  return mat;
}
