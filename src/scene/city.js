import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { wetStreet, facadeDetails } from './atmosphere.js';
import {
  createGlassTowerTextures,
  createMasonryBuildingTextures,
  createStorefrontTexture,
  createCityRoadTexture,
  createSidewalkTexture,
  createFuzzParticleTexture,
} from './textures.js';

/**
 * Builds a realistic, densely detailed downtown city center intersection & plaza.
 * Scale: 1 Three.js unit = 1 meter.
 * Includes interactive physics targets: skyscrapers (glass & concrete), vehicles with
 * live spring suspension & alarms, bendable lampposts/traffic signals, toppleable street
 * props, swaying trees, lint smudge decals, glass/debris bursts, and rain system.
 */
export class CityEnvironment {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.buildings = [];
    this.vehicles = [];
    this.poles = [];
    this.props = [];
    this.trees = [];
    this.smudgeDecals = [];


    // Dynamic physics particles (lint tufts, blown papers, glass/concrete shards)
    this.particles = [];
    this.fuzzTexture = createFuzzParticleTexture();

    // Shared geometries/materials for dynamic particles
    this.lintGeo = new THREE.PlaneGeometry(0.42, 0.42);
    this.paperGeo = new THREE.PlaneGeometry(0.32, 0.42);
    this.shardGeo = new THREE.TetrahedronGeometry(0.24, 0);

    // Damage tallies driven strictly by physics outcomes
    this.damageStats = {
      buildingsCollapsed: 0,
      windowsBroken: 0,
      fleeceSmudges: 0,
      carsCrushed: 0,
      carsDented: 0,
      carAlarmsTriggered: 0,
      lamppostsBent: 0,
      lamppostsSnapped: 0,
      propsToppled: 0,
      fuzzShedKg: 0,
    };

    this._buildGroundAndRoads();
    this._buildBuildings();
    this._buildStreetFurniture();
    this._buildVehicles();
    this._buildDistantSkyline();
    this._buildRainSystem();
  }

  _buildGroundAndRoads() {
    // Central road intersection (110m x 110m)
    const roadTex = createCityRoadTexture();
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.86,
      metalness: 0.05,
    });
    const road = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    this.group.add(road);
    this.wetness = wetStreet(this.group);

    // Outer ground extension
    const outerMat = new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.92 });
    const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(460, 460), outerMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.04;
    outerGround.receiveShadow = true;
    this.group.add(outerGround);

    // Four raised concrete sidewalk corner blocks (curb height 0.16m)
    // Roads run along X in [-16, 16] and Z in [-16, 16] (wide 4-lane metropolitan avenues!)
    const swTex = createSidewalkTexture();
    const swMat = new THREE.MeshStandardMaterial({
      map: swTex,
      roughness: 0.84,
      metalness: 0.02,
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x7a7d80, roughness: 0.9 });

    const blockSize = 44;
    const blockOffset = 16 + blockSize / 2; // Inner curb edge sits cleanly at ±16m!
    const corners = [
      [-blockOffset, -blockOffset],
      [blockOffset, -blockOffset],
      [-blockOffset, blockOffset],
      [blockOffset, blockOffset],
    ];

    for (const [cx, cz] of corners) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(blockSize, 0.18, blockSize), [
        curbMat, curbMat, swMat, curbMat, curbMat, curbMat,
      ]);
      slab.position.set(cx, 0.09, cz);
      slab.receiveShadow = true;
      slab.castShadow = true;
      this.group.add(slab);
    }

    // Subtle plaza paving accent at SE corner (busy coffee plaza!)
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0xb5aba0, roughness: 0.78 });
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(10, 0.02, 10), plazaMat);
    plaza.position.set(22, 0.19, 22);
    plaza.receiveShadow = true;
    this.group.add(plaza);
  }

  _buildBuildings() {
    // 4 primary corner buildings right on the intersection (set back 5.5m from curb for wide crowded sidewalks!)
    // Sidewalk edges are at ±16m, so building facades face the street at ±22.5m.
    const specs = [
      // NW Corner: Modern blue-glass skyscraper ("METRO PLAZA TOWER")
      {
        name: 'Metro Glass Tower',
        x: -32.5, z: -32.5, w: 20, d: 20, h: 74,
        style: 'glass', tint: '#385c78', mullion: '#1b242d',
        shop: 'METRO BANK', shopAccent: '#1f4f82',
        targetType: 'curtainGlass',
      },
      // NE Corner: Classic red-brick / terracotta pre-war office & retail
      {
        name: 'Henson Mercantile Bldg',
        x: 32.5, z: -32.5, w: 20, d: 20, h: 48,
        style: 'masonry', base: '#9e5d47', trim: '#d5c7b2',
        shop: 'MIDTOWN DELI', shopAccent: '#b83227',
        targetType: 'concreteFacade',
      },
      // SW Corner: Sleek dark-steel & teal glass high-rise
      {
        name: 'Apex Financial Center',
        x: -32.5, z: 32.5, w: 20, d: 20, h: 66,
        style: 'glass', tint: '#2d585e', mullion: '#192226',
        shop: 'CITY COFFEE', shopAccent: '#2b6e4c',
        targetType: 'curtainGlass',
      },
      // SE Corner: Limestone Art-Deco building behind the busy outdoor cafe plaza
      {
        name: 'Grand Arcade Building',
        x: 35.5, z: 35.5, w: 18, d: 18, h: 54,
        style: 'masonry', base: '#c2b49a', trim: '#dfd5c3',
        shop: 'PLAZA CAFE', shopAccent: '#c97822',
        targetType: 'concreteFacade',
      },
      // Secondary framing mid-block towers along avenues
      { name: 'North Tower West', x: -33, z: -55, w: 20, d: 20, h: 86, style: 'glass', tint: '#425b70', mullion: '#222b33', targetType: 'curtainGlass' },
      { name: 'North Tower East', x: 33, z: -55, w: 20, d: 20, h: 62, style: 'masonry', base: '#87786a', trim: '#c7beb2', targetType: 'concreteFacade' },
      { name: 'South Tower West', x: -33, z: 56, w: 20, d: 20, h: 52, style: 'masonry', base: '#a66b52', trim: '#d8ccb8', targetType: 'concreteFacade' },
      { name: 'South Tower East', x: 34, z: 57, w: 20, d: 20, h: 78, style: 'glass', tint: '#344c63', mullion: '#1b2229', targetType: 'curtainGlass' },
      { name: 'West Ave Tower N', x: -55, z: -33, w: 20, d: 20, h: 68, style: 'masonry', base: '#b0a28f', trim: '#ddd4c5', targetType: 'concreteFacade' },
      { name: 'West Ave Tower S', x: -55, z: 33, w: 20, d: 20, h: 82, style: 'glass', tint: '#3d5e7a', mullion: '#1e2730', targetType: 'curtainGlass' },
      { name: 'East Ave Tower N', x: 55, z: -33, w: 20, d: 20, h: 74, style: 'glass', tint: '#355366', mullion: '#1c242b', targetType: 'curtainGlass' },
      { name: 'East Ave Tower S', x: 56, z: 35, w: 20, d: 20, h: 46, style: 'masonry', base: '#8c5a46', trim: '#cbbba6', targetType: 'concreteFacade' },
    ];

    const roofMat = new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.9 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xc8bfb0, roughness: 0.78 });
    const hvacMat = new THREE.MeshStandardMaterial({ color: 0x7a8086, roughness: 0.6, metalness: 0.35 });

    for (const s of specs) {
      const bGroup = new THREE.Group();
      bGroup.position.set(s.x, 0.18, s.z);

      // Upper tower facade material
      let sideMat;
      if (s.style === 'glass') {
        const tex = createGlassTowerTextures(s.tint, s.mullion);
        tex.map.repeat.set(Math.max(1, Math.round(s.w / 14)), Math.max(1, Math.round(s.h / 52)));
        tex.roughnessMap.repeat.copy(tex.map.repeat);
        sideMat = new THREE.MeshStandardMaterial({
          map: tex.map,
          roughnessMap: tex.roughnessMap,
          roughness: 0.32,
          metalness: 0.55,
          envMapIntensity: 1.25,
        });
      } else {
        const tex = createMasonryBuildingTextures(s.base, s.trim);
        tex.map.repeat.set(Math.max(1, Math.round(s.w / 16)), Math.max(1, Math.round(s.h / 39)));
        tex.roughnessMap.repeat.copy(tex.map.repeat);
        sideMat = new THREE.MeshStandardMaterial({
          map: tex.map,
          roughnessMap: tex.roughnessMap,
          roughness: 0.78,
          metalness: 0.12,
        });
      }

      // Lit interiors stay warm on shaded facades.
      sideMat.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          float lit = smoothstep(0.22,0.48,diffuseColor.r - diffuseColor.b);
          totalEmissiveRadiance += lit * diffuseColor.rgb * 1.9;
        `);
      };
      facadeDetails(bGroup,s);
      // Main shaft
      const shaftH = s.h - 4.8;
      const shaft = new THREE.Mesh(
        new THREE.BoxGeometry(s.w, shaftH, s.d),
        [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat]
      );
      shaft.position.y = 4.8 + shaftH / 2;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      bGroup.add(shaft);

      // Ground-floor retail storefront base (4.8m tall)
      const shopTex = createStorefrontTexture(s.shop || 'DOWNTOWN RETAIL', s.shopAccent || '#384e66');
      const shopMat = new THREE.MeshStandardMaterial({
        map: shopTex, emissiveMap: shopTex, emissive: 0xffcfaa, emissiveIntensity: 1.2,
        roughness: 0.42,
        metalness: 0.2,
      });
      const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(s.w + 0.16, 4.8, s.d + 0.16),
        [shopMat, shopMat, roofMat, roofMat, shopMat, shopMat]
      );
      baseMesh.position.y = 2.4;
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      bGroup.add(baseMesh);

      // Fabric awnings on street-facing sides of the 4 main corner buildings
      if (s.shop) {
        const awningMat = new THREE.MeshStandardMaterial({
          color: s.shopAccent,
          roughness: 0.85,
          side: THREE.DoubleSide,
        });
        const faceX = s.x < 0 ? 1 : -1;
        const faceZ = s.z < 0 ? 1 : -1;

        const awning1 = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.65, 0.14, 1.9), awningMat);
        awning1.position.set(0, 3.55, faceZ * (s.d / 2 + 0.85));
        awning1.rotation.x = faceZ * 0.28;
        awning1.castShadow = true;
        bGroup.add(awning1);

        const awning2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, s.d * 0.65), awningMat);
        awning2.position.set(faceX * (s.w / 2 + 0.85), 3.55, 0);
        awning2.rotation.z = -faceX * 0.28;
        awning2.castShadow = true;
        bGroup.add(awning2);
      }

      // Rooftop parapet cornice & penthouse / HVAC / wooden NYC water tower
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.6, 1.0, s.d + 0.6), trimMat);
      parapet.position.y = s.h + 0.5;
      parapet.castShadow = true;
      bGroup.add(parapet);

      const penthouse = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.45, 4.2, s.d * 0.45), hvacMat);
      penthouse.position.set(-s.w * 0.12, s.h + 2.1, -s.d * 0.1);
      penthouse.castShadow = true;
      bGroup.add(penthouse);

      if (s.style === 'masonry') {
        // Classic rooftop cedar water tower
        const wtGroup = new THREE.Group();
        wtGroup.position.set(s.w * 0.24, s.h, s.d * 0.22);
        const legMat = new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.7 });
        for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.8, 6), legMat);
          leg.position.set(lx, 1.4, lz);
          wtGroup.add(leg);
        }
        const tankMat = new THREE.MeshStandardMaterial({ color: 0x7d5c42, roughness: 0.9 });
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 3.2, 12), tankMat);
        tank.position.y = 4.2;
        wtGroup.add(tank);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.3, 12), new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.8 }));
        cone.position.y = 6.45;
        wtGroup.add(cone);
        bGroup.add(wtGroup);
      }

      this.group.add(bGroup);

      this.buildings.push({
        name: s.name,
        mesh: bGroup,
        x: s.x,
        z: s.z,
        halfW: s.w / 2,
        halfD: s.d / 2,
        height: s.h,
        targetType: s.targetType,
        baseX: s.x,
        baseZ: s.z,
        shakeTime: 0,
        shakeAmp: 0,
        cracks: 0,
      });
    }
  }

  _buildDistantSkyline() {
    const facades = [createGlassTowerTextures('#274361').map,createMasonryBuildingTextures('#624e50').map];
    const towers = facades.map(map => {
      map.repeat.set(1,2);
      return new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffd49a,emissiveIntensity:0.36});
    });
    for (let i = 0; i < 76; i++) {
      const angle = (i / 76) * Math.PI * 2;
      const dist = 94 + (i % 4) * 28;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const w = 15 + (i % 5) * 3.5;
      const d = 15 + ((i * 3) % 5) * 3.5;
      const h = Math.min(Math.abs(x),Math.abs(z)) < 18 ? 17 + i % 15 : 28 + ((i * 19) % 68);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towers[i%2]);
      mesh.position.set(x, h / 2, z);
      this.group.add(mesh);
    }
  }

  _buildStreetFurniture() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.45, metalness: 0.72 });
    const lampGlowMat = new THREE.MeshStandardMaterial({ color: 0xfff3d1, emissive: 0xffe4a0, emissiveIntensity: 5 });

    // 8 streetlamps + 4 traffic light poles at intersection corners
    const poleConfigs = [
      { x: -16.8, z: -16.8, rot: Math.PI * 0.25, isSignal: true },
      { x: 16.8, z: -16.8, rot: -Math.PI * 0.25, isSignal: true },
      { x: -16.8, z: 16.8, rot: Math.PI * 0.75, isSignal: true },
      { x: 16.8, z: 16.8, rot: -Math.PI * 0.75, isSignal: true },
      { x: -16.8, z: -30, rot: Math.PI * 0.5, isSignal: false },
      { x: 16.8, z: -30, rot: -Math.PI * 0.5, isSignal: false },
      { x: -16.8, z: 30, rot: Math.PI * 0.5, isSignal: false },
      { x: 16.8, z: 30, rot: -Math.PI * 0.5, isSignal: false },
      { x: -30, z: -16.8, rot: 0, isSignal: false },
      { x: 30, z: -16.8, rot: 0, isSignal: false },
      { x: -30, z: 16.8, rot: Math.PI, isSignal: false },
      { x: 30, z: 16.8, rot: Math.PI, isSignal: false },
    ];

    for (const cfg of poleConfigs) {
      const pivot = new THREE.Group();
      pivot.position.set(cfg.x, 0.18, cfg.z);

      const postH = cfg.isSignal ? 6.4 : 7.2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, postH, 8), poleMat);
      post.position.y = postH / 2;
      post.castShadow = true;
      pivot.add(post);

      if (cfg.isSignal) {
        // Cantilever traffic signal arm extending over roadway
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 4.4, 8), poleMat);
        arm.rotation.z = Math.PI / 2;
        arm.position.set(cfg.x < 0 ? 2.1 : -2.1, postH - 0.5, 0);
        pivot.add(arm);

        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 1.25, 0.4),
          new THREE.MeshStandardMaterial({ color: 0xd9a11e, roughness: 0.4 })
        );
        box.position.set(cfg.x < 0 ? 3.5 : -3.5, postH - 1.0, 0);
        pivot.add(box);

        // Red/amber/green lenses
        const colors = [0xff2a2a, 0xffaa00, 0x22dd55];
        for (let l = 0; l < 3; l++) {
          const lens = new THREE.Mesh(
            new THREE.CircleGeometry(0.11, 10),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(colors[l]).multiplyScalar(l === 0 ? 6 : 0.08), side: THREE.DoubleSide })
          );
          lens.position.set(cfg.x < 0 ? 3.5 : -3.5, postH - 0.68 - l * 0.32, cfg.z < 0 ? 0.21 : -0.21);
          pivot.add(lens);
        }
      } else {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.8, 6), poleMat);
        arm.rotation.z = Math.PI / 2;
        arm.position.set(cfg.x < 0 ? 0.85 : -0.85, postH - 0.15, 0);
        pivot.add(arm);

        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 0.34), lampGlowMat);
        lamp.position.set(cfg.x < 0 ? 1.55 : -1.55, postH - 0.26, 0);
        pivot.add(lamp);
      }

      this.group.add(pivot);
      this.poles.push({
        pivot,
        x: cfg.x,
        z: cfg.z,
        bendAngleX: 0,
        bendAngleZ: 0,
        velX: 0,
        velZ: 0,
        targetBendX: 0,
        targetBendZ: 0,
        bent: false,
        snapped: false,
      });
    }

    // Fire hydrants
    const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xc92a22, roughness: 0.42, metalness: 0.3 });
    for (const [hx, hz] of [[-17.3, -21], [17.3, 20.5], [-21.5, 17.3], [21.5, -17.3]]) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.82, 8), hydrantMat);
      h.position.set(hx, 0.59, hz);
      h.castShadow = true;
      this.group.add(h);
    }

    // Dynamic toppleable street props: Cafe umbrellas at SE plaza, trash cans, hot-dog cart, newspaper boxes
    const umbrellaColors = [0xd93b3b, 0x2878c4, 0xe8a825, 0x2b8f5e, 0xd44b82];
    const umbrellaSpots = [
      [19.5, 19.5], [23.5, 19.5], [19.5, 23.5], [23.8, 24.0], [21.5, 21.5],
      [-19.5, 19.8], [-19.5, -19.8], [19.8, -19.8],
    ];
    umbrellaSpots.forEach(([ux, uz], idx) => {
      const uGroup = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.35, 6), poleMat);
      pole.position.y = 1.18;
      uGroup.add(pole);
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(1.45, 0.55, 8),
        new THREE.MeshStandardMaterial({ color: umbrellaColors[idx % umbrellaColors.length], roughness: 0.8, side: THREE.DoubleSide })
      );
      canopy.position.y = 2.35;
      canopy.castShadow = true;
      uGroup.add(canopy);
      const table = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.6 }));
      table.position.y = 0.78;
      uGroup.add(table);

      uGroup.position.set(ux, 0.18, uz);
      this.group.add(uGroup);
      this._registerDynamicProp(uGroup, 'Cafe Umbrella', 14);
    });

    // Metal city trash cans
    const trashMat = new THREE.MeshStandardMaterial({ color: 0x305940, roughness: 0.6, metalness: 0.4 });
    const trashSpots = [
      [-17.8, -18.5], [17.8, -18.5], [-17.8, 18.5], [17.8, 18.5],
      [-18.2, -25.5], [18.2, 26.5], [-25.5, 18.2], [26.5, -18.2],
    ];
    for (const [tx, tz] of trashSpots) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.95, 10), trashMat);
      can.position.set(tx, 0.66, tz);
      can.castShadow = true;
      this.group.add(can);
      this._registerDynamicProp(can, 'Trash Can', 18);
    }

    // Iconic NYC-style Hot Dog Cart on the SW sidewalk!
    const cartGroup = new THREE.Group();
    const cartBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.05, 0.95),
      new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.35, metalness: 0.65 })
    );
    cartBody.position.y = 0.78;
    cartBody.castShadow = true;
    cartGroup.add(cartBody);
    const cartUmbrella = new THREE.Mesh(
      new THREE.ConeGeometry(1.55, 0.65, 8),
      new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.75, side: THREE.DoubleSide })
    );
    cartUmbrella.position.y = 2.45;
    cartUmbrella.castShadow = true;
    cartGroup.add(cartUmbrella);
    const cartPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6), poleMat);
    cartPole.position.y = 1.65;
    cartGroup.add(cartPole);
    cartGroup.position.set(-18.8, 0.18, 22.0);
    this.group.add(cartGroup);
    this._registerDynamicProp(cartGroup, 'Hot Dog Cart', 85);

    // Sidewalk street trees (sway from giant puppet wind gusts!)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x544032, roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6e38, roughness: 0.85 });
    const treeSpots = [
      [-18.8, -28], [18.8, -28], [-18.8, 28], [18.8, 28],
      [-28, -18.8], [28, -18.8], [-28, 18.8], [28, 18.8],
    ];
    for (const [tx, tz] of treeSpots) {
      const tGroup = new THREE.Group();
      tGroup.position.set(tx, 0.18, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.0, 7), trunkMat);
      trunk.position.y = 1.5;
      trunk.castShadow = true;
      tGroup.add(trunk);

      const canopy = new THREE.Group();
      canopy.position.y = 3.5;
      for (let i = 0; i < 4; i++) {
        const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45 - i * 0.12, 1), leafMat);
        blob.position.set(
          Math.cos(i * 1.7) * 0.65,
          (i % 2) * 0.55,
          Math.sin(i * 1.7) * 0.65
        );
        blob.castShadow = true;
        canopy.add(blob);
      }
      tGroup.add(canopy);
      this.group.add(tGroup);
      this.trees.push({ group: tGroup, canopy, x: tx, z: tz, swayX: 0, swayZ: 0, velX: 0, velZ: 0 });
    }
  }

  _registerDynamicProp(mesh, label, massKg) {
    this.props.push({
      mesh,
      label,
      massKg,
      homePos: mesh.position.clone(),
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      toppled: false,
      active: false,
    });
  }

  _buildVehicles() {
    // Realistic taxis, sedans, SUVs, delivery vans, and a city bus stopped around the intersection
    const vehicleSpecs = [
      // Right inside/entering the intersection (directly underfoot for dramatic stomp physics!)
      { x: -4.2, z: 7.5, rot: 0, type: 'taxi' },
      { x: 4.5, z: -6.8, rot: Math.PI, type: 'taxi' },
      { x: -8.5, z: -4.2, rot: Math.PI / 2, type: 'sedan', color: 0x2f435a },
      { x: 8.8, z: 4.0, rot: -Math.PI / 2, type: 'taxi' },
      { x: -11.5, z: 11.0, rot: 0.22, type: 'sedan', color: 0x8f2424 },
      { x: 11.2, z: -11.0, rot: Math.PI - 0.18, type: 'suv', color: 0x26292e },
      // Queued along the 4 avenues
      { x: -4.2, z: 22.0, rot: 0, type: 'bus' },
      { x: -10.0, z: 24.5, rot: 0, type: 'taxi' },
      { x: 4.2, z: 25.0, rot: Math.PI, type: 'sedan', color: 0xc8ccd0 },
      { x: 10.2, z: 29.0, rot: Math.PI, type: 'van', color: 0xe6e8eb },
      { x: 4.2, z: -22.0, rot: Math.PI, type: 'taxi' },
      { x: 10.0, z: -25.0, rot: Math.PI, type: 'sedan', color: 0x3b4d3b },
      { x: -4.2, z: -24.0, rot: 0, type: 'van', color: 0xdce2e8 },
      { x: -10.2, z: -28.0, rot: 0, type: 'suv', color: 0x1f2833 },
      { x: -23.0, z: 4.2, rot: -Math.PI / 2, type: 'taxi' },
      { x: -28.5, z: 10.0, rot: -Math.PI / 2, type: 'sedan', color: 0x5c6670 },
      { x: -24.0, z: -4.2, rot: Math.PI / 2, type: 'bus' },
      { x: 23.0, z: -4.2, rot: Math.PI / 2, type: 'taxi' },
      { x: 28.0, z: -10.0, rot: Math.PI / 2, type: 'suv', color: 0x73322b },
      { x: 24.5, z: 4.2, rot: -Math.PI / 2, type: 'sedan', color: 0x2a3f54 },
    ];

    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2b38, roughness: 0.14, metalness: 0.75 });
    const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5,4.6,3.4) });
    const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4,0.04,0.01) });

    for (const v of vehicleSpecs) {
      const root = new THREE.Group();
      root.position.set(v.x, 0, v.z);
      root.rotation.y = v.rot;

      const bodyGroup = new THREE.Group();
      root.add(bodyGroup);

      let w = 1.9, h = 1.48, l = 4.6;
      let paintColor = v.color || 0xf2ba16;
      if (v.type === 'taxi') paintColor = 0xf2b713;
      if (v.type === 'bus') { w = 2.55; h = 3.1; l = 10.6; paintColor = 0xdce4ed; }
      if (v.type === 'van') { w = 2.1; h = 2.4; l = 5.6; }
      if (v.type === 'suv') { w = 2.0; h = 1.78; l = 4.85; }

      const paintMat = new THREE.MeshStandardMaterial({
        color: paintColor,
        roughness: 0.28,
        metalness: 0.38,
      });

      if (v.type === 'bus') {
        const shell = new THREE.Mesh(new THREE.BoxGeometry(w, h - 0.5, l), paintMat);
        shell.position.y = h / 2 + 0.15;
        shell.castShadow = true;
        shell.receiveShadow = true;
        bodyGroup.add(shell);
        // Blue transit stripe
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.04, 0.42, l + 0.02),
          new THREE.MeshStandardMaterial({ color: 0x1d5fa8, roughness: 0.4 })
        );
        stripe.position.y = 1.15;
        bodyGroup.add(stripe);
        // Windows band
        const winBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 1.05, l - 0.6), glassMat);
        winBand.position.y = 2.15;
        bodyGroup.add(winBand);
      } else {
        // Lower chassis
        const lowerH = v.type === 'van' ? 1.15 : 0.72;
        const lower = new THREE.Mesh(new RoundedBoxGeometry(w, lowerH, l, 2, 0.21), paintMat);
        lower.position.y = 0.38 + lowerH / 2;
        lower.castShadow = true;
        lower.receiveShadow = true;
        bodyGroup.add(lower);

        // Cabin greenhouse
        const cabL = v.type === 'van' ? l * 0.78 : (v.type === 'suv' ? l * 0.64 : l * 0.52);
        const cabH = v.type === 'van' ? 0.92 : 0.62;
        const cabin = new THREE.Mesh(new RoundedBoxGeometry(w - 0.22, cabH, cabL, 2, 0.19), paintMat);
        cabin.position.set(0, 0.38 + lowerH + cabH / 2 - 0.04, v.type === 'van' ? -0.35 : -0.15);
        cabin.castShadow = true;
        bodyGroup.add(cabin);

        // Windshield & side windows
        const glass = new THREE.Mesh(new RoundedBoxGeometry(w - 0.16, cabH - 0.14, cabL + 0.06,2,0.12), glassMat);
        glass.position.copy(cabin.position);
        for (const mesh of [glass,cabin]) {
          const attr = mesh.geometry.attributes.position;
          for (let i=0;i<attr.count;i++) {
            const top = Math.max(0,attr.getY(i)/cabH + 0.5);
            attr.setZ(i,attr.getZ(i)*(1-top*0.29));
            attr.setX(i,attr.getX(i)*(1-top*0.12));
          }
          mesh.geometry.computeVertexNormals();
        }
        bodyGroup.add(glass);
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(w-0.23,cabH-0.1,0.11),paintMat);
        pillar.position.copy(cabin.position);
        bodyGroup.add(pillar);

        // NYC Taxi roof medallion light
        if (v.type === 'taxi') {
          const sign = new THREE.Mesh(
            new THREE.BoxGeometry(0.68, 0.2, 0.26),
            new THREE.MeshStandardMaterial({ color: 0xfff0a8, emissive: 0xffd24d, emissiveIntensity: 0.65 })
          );
          sign.position.set(0, 0.38 + lowerH + cabH + 0.06, -0.05);
          bodyGroup.add(sign);
        }
      }

      // Headlights & brake lights (brake lights flash when car alarm triggers!)
      const hlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.06), headMat.clone());
      hlLeft.position.set(-w * 0.34, 0.72, l / 2 + 0.01);
      const hlRight = hlLeft.clone();
      hlRight.position.x = w * 0.34;
      bodyGroup.add(hlLeft, hlRight);

      const tlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.06), tailMat.clone());
      tlLeft.position.set(-w * 0.34, 0.74, -l / 2 - 0.01);
      const tlRight = tlLeft.clone();
      tlRight.position.x = w * 0.34;
      bodyGroup.add(tlLeft, tlRight);

      // Wheels
      const wheelZ = l * 0.32;
      for (const wx of [-w / 2 + 0.06, w / 2 - 0.06]) {
        for (const wz of [-wheelZ, wheelZ]) {
          const wh = new THREE.Mesh(wheelGeo, wheelMat);
          wh.position.set(wx, 0.36, wz);
          root.add(wh);
        }
      }

      this.group.add(root);
      this.vehicles.push({
        root,
        bodyGroup,
        type: v.type,
        x: v.x,
        z: v.z,
        radius: Math.max(w, l) * 0.52,
        height: h,
        suspY: 0,
        suspVel: 0,
        roll: 0,
        rollVel: 0,
        pitch: 0,
        pitchVel: 0,
        alarmTimer: 0,
        crushed: false,
        dented: false,
        hlLeft,
        hlRight,
      });
    }
  }

  _buildRainSystem() {
    const count = 2200;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 55;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const streak = document.createElement('canvas');
    streak.width = streak.height = 64;
    const ctx = streak.getContext('2d');
    const line = ctx.createLinearGradient(0,0,0,64);
    line.addColorStop(0,'#ffffff00');
    line.addColorStop(0.72,'#ffffff');
    line.addColorStop(1,'#ffffff00');
    ctx.strokeStyle = line;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(29,0);
    ctx.lineTo(35,64);
    ctx.stroke();
    const mat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(streak),
      color: 0xc2d8ee,
      size: 1.24,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  }

  setRaining(active) {
    this.rainPoints.visible = active;
    this.wetness.value = active ? 0.53 : 0.28;
  }

  /**
   * Apply a real physics impact event to the closest matching city object
   * and trigger authentic visual consequences (smudges vs. shattered glass,
   * bouncing suspension vs. crushed roof, bent pole, lint clouds).
   */
  applyPhysicsImpact(worldPos, impactResult, puppetColorHex = 0xe86c24, impactDir = new THREE.Vector3(1, 0, 0)) {
    const { outcomeCode, peakForceKN, lintShedKg } = impactResult;

    // 1. Shed colorful Antron fleece lint tufts into the air if dry Muppet!
    if (lintShedKg > 0.05) {
      this.damageStats.fuzzShedKg += lintShedKg;
      const tuftCount = Math.min(34, Math.floor(8 + lintShedKg * 14));
      this.spawnLintBurst(worldPos, puppetColorHex, tuftCount);
    }

    // 2. Outcome-specific structural effects
    if (outcomeCode === 'GLASS_SMUDGE' || outcomeCode === 'HARMLESS_SQUISH') {
      const b = this.findNearestBuilding(worldPos);
      if (b && outcomeCode === 'GLASS_SMUDGE') {
        this.damageStats.fleeceSmudges++;
        const smudgeSize = impactResult.bodyPart === 'torso' ? 7.2 : 3.8;
        this._spawnFleeceSmudgeDecal(b, worldPos, puppetColorHex, smudgeSize);
      }
      if (b) {
        // Tiny harmless tremor on the building
        b.shakeTime = 0.25;
        b.shakeAmp = impactResult.bodyPart === 'torso' ? 0.06 : 0.03;
      }
    } else if (outcomeCode === 'GLASS_SHATTER') {
      const b = this.findNearestBuilding(worldPos);
      this.damageStats.windowsBroken += Math.floor(3 + impactResult.damageLevel * 10);
      this.spawnDebrisBurst(worldPos, 0x8cc7e8, 28, true);
      if (b) {
        this._spawnShatteredWindowPatch(b, worldPos);
        b.shakeTime = 0.45;
        b.shakeAmp = 0.24;
      }
    } else if (outcomeCode === 'CONCRETE_SHATTER') {
      const b = this.findNearestBuilding(worldPos);
      this.damageStats.windowsBroken += 6;
      this.spawnDebrisBurst(worldPos, 0x8a8278, 36, false);
      if (b) {
        b.cracks++;
        this._spawnShatteredWindowPatch(b, worldPos, 0x262422);
        b.shakeTime = 0.6;
        b.shakeAmp = 0.42;
        if (b.cracks >= 4) {
          this.damageStats.buildingsCollapsed++;
        }
      }
    } else if (outcomeCode === 'CAR_BOUNCED' || outcomeCode === 'CAR_DENTED' || outcomeCode === 'CAR_CRUSHED') {
      const car = this.findNearestVehicle(worldPos, 9.5);
      if (car) {
        // Compress real spring suspension!
        car.suspVel -= Math.min(6.5, 2.2 + peakForceKN * 0.04);
        car.rollVel += (Math.random() - 0.5) * 3.8;
        car.pitchVel += (Math.random() - 0.5) * 2.6;

        if (car.alarmTimer <= 0.1) {
          this.damageStats.carAlarmsTriggered++;
        }
        car.alarmTimer = 7.5;


        if (outcomeCode === 'CAR_CRUSHED' && !car.crushed) {
          car.crushed = true;
          this.damageStats.carsCrushed++;
          car.bodyGroup.scale.set(1.12, 0.52, 1.06);
          this.spawnDebrisBurst(new THREE.Vector3(car.x, 1.2, car.z), 0x99cfe8, 16, true);
        } else if (outcomeCode === 'CAR_DENTED' && !car.dented && !car.crushed) {
          car.dented = true;
          this.damageStats.carsDented++;
          car.bodyGroup.scale.set(1.03, 0.86, 1.01);
        }
      }
    } else if (outcomeCode === 'POLE_BENT' || outcomeCode === 'POLE_SNAPPED' || outcomeCode === 'POLE_WOBBLED') {
      const pole = this.findNearestPole(worldPos, 10.0);
      if (pole) {
        const pushX = impactDir.x || (Math.random() - 0.5);
        const pushZ = impactDir.z || (Math.random() - 0.5);
        if (outcomeCode === 'POLE_SNAPPED' && !pole.snapped) {
          pole.snapped = true;
          this.damageStats.lamppostsSnapped++;
          pole.targetBendX = pushZ * 1.42;
          pole.targetBendZ = -pushX * 1.42;
          pole.velX += pushZ * 3.5;
          pole.velZ -= pushX * 3.5;
        } else if (outcomeCode === 'POLE_BENT' && !pole.bent && !pole.snapped) {
          pole.bent = true;
          this.damageStats.lamppostsBent++;
          pole.targetBendX = pushZ * 0.44;
          pole.targetBendZ = -pushX * 0.44;
          pole.velX += pushZ * 2.2;
          pole.velZ -= pushX * 2.2;
        } else {
          pole.velX += pushZ * 1.4;
          pole.velZ -= pushX * 1.4;
        }
      }
    } else if (outcomeCode === 'PROP_TOPPLED') {
      this.disturbNearbyProps(worldPos, 12.0, impactDir, 6.5);
    }

    // Air displacement from ANY giant 80ft slam also blows loose newspapers & sidewalk clutter!
    this.spawnBlownPapers(worldPos, 5);
    this.disturbNearbyProps(worldPos, 9.5, impactDir, 3.2);
  }

  /**
   * Apply aerodynamic gust field from swinging 80ft limbs to trees, loose papers, and lightweight props
   */
  applyWindGust(centerPos, windDir, gustSpeedMS, dt) {
    if (gustSpeedMS < 2.2) return;
    for (const tree of this.trees) {
      const dx = tree.x - centerPos.x;
      const dz = tree.z - centerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 26) {
        const factor = (1 - dist / 26) * (gustSpeedMS / 14);
        tree.velX += windDir.x * factor * 4.5 * dt;
        tree.velZ += windDir.z * factor * 4.5 * dt;
      }
    }
    if (gustSpeedMS > 7.5) {
      for (const prop of this.props) {
        const dx = prop.mesh.position.x - centerPos.x;
        const dz = prop.mesh.position.z - centerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 13 && prop.massKg < 25) {
          const force = (1 - dist / 13) * (gustSpeedMS - 6.5) * 0.9;
          prop.vel.x += windDir.x * force * dt * 8;
          prop.vel.z += windDir.z * force * dt * 8;
          prop.vel.y += force * dt * 2.8;
          prop.angVel.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
          if (!prop.toppled) {
            prop.toppled = true;
            this.damageStats.propsToppled++;
          }
          prop.active = true;
        }
      }
    }
  }

  disturbNearbyProps(worldPos, radius, dir, impulse) {
    for (const prop of this.props) {
      const d = prop.mesh.position.distanceTo(worldPos);
      if (d < radius) {
        const falloff = 1 - d / radius;
        const kick = (impulse * falloff * 18) / Math.max(prop.massKg, 12);
        prop.vel.x += (dir.x + (Math.random() - 0.5) * 0.8) * kick;
        prop.vel.z += (dir.z + (Math.random() - 0.5) * 0.8) * kick;
        prop.vel.y += Math.min(5.5, 1.4 + kick * 0.75);
        prop.angVel.set(
          (Math.random() - 0.5) * 5,
          (Math.random() - 0.5) * 4,
          (Math.random() - 0.5) * 5
        );
        if (!prop.toppled) {
          prop.toppled = true;
          this.damageStats.propsToppled++;
        }
        prop.active = true;
      }
    }
  }

  _spawnFleeceSmudgeDecal(building, worldPos, colorHex, size = 3.8) {
    // Clamp smudge onto the nearest exterior facade plane of the building
    const lx = worldPos.x - building.x;
    const lz = worldPos.z - building.z;
    const mat = new THREE.MeshBasicMaterial({
      map: this.fuzzTexture,
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    const y = THREE.MathUtils.clamp(worldPos.y, 5.5, building.height - 3);

    if (Math.abs(lx) > Math.abs(lz)) {
      const sign = Math.sign(lx) || 1;
      decal.position.set(building.x + sign * (building.halfW + 0.14), y, THREE.MathUtils.clamp(worldPos.z, building.z - building.halfD + 2, building.z + building.halfD - 2));
      decal.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      const sign = Math.sign(lz) || 1;
      decal.position.set(THREE.MathUtils.clamp(worldPos.x, building.x - building.halfW + 2, building.x + building.halfW - 2), y, building.z + sign * (building.halfD + 0.14));
      decal.rotation.y = sign > 0 ? 0 : Math.PI;
    }
    this._placeDecal(decal);
  }

  _placeDecal(decal) {
    this.group.add(decal);
    this.smudgeDecals.push(decal);
    if (this.smudgeDecals.length > 36) {
      const old = this.smudgeDecals.shift();
      this.group.remove(old);
      old.geometry.dispose();
      old.material.dispose();
    }
  }

  _spawnShatteredWindowPatch(building, worldPos, colorHex = 0x111519) {
    const lx = worldPos.x - building.x;
    const lz = worldPos.z - building.z;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide });
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.6), mat);
    const y = THREE.MathUtils.clamp(worldPos.y, 4.0, building.height - 3);

    if (Math.abs(lx) > Math.abs(lz)) {
      const sign = Math.sign(lx) || 1;
      patch.position.set(building.x + sign * (building.halfW + 0.16), y, THREE.MathUtils.clamp(worldPos.z, building.z - building.halfD + 2, building.z + building.halfD - 2));
      patch.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      const sign = Math.sign(lz) || 1;
      patch.position.set(THREE.MathUtils.clamp(worldPos.x, building.x - building.halfW + 2, building.x + building.halfW - 2), y, building.z + sign * (building.halfD + 0.16));
      patch.rotation.y = sign > 0 ? 0 : Math.PI;
    }
    this._placeDecal(patch);
  }

  spawnLintBurst(pos, colorHex, count = 18) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.fuzzTexture,
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.lintGeo, mat);
      const scale = 0.2 + Math.random() * 0.73;
      mesh.scale.setScalar(scale);
      mesh.position.copy(pos).add(new THREE.Vector3(
        (Math.random() - 0.5) * 3.0,
        (Math.random() - 0.5) * 3.0,
        (Math.random() - 0.5) * 3.0
      ));
      this.group.add(mesh);

      mesh.layers.set(1);
      this.particles.push({
        mesh,
        kind: 'lint',
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 23,
          2 + Math.random() * 6,
          (Math.random() - 0.5) * 23
        ),
        age: 0,
        maxAge: 2.5 + Math.random() * 2.5,
        drag: 0.9, // Super floaty lint!
        gravity: 1.6,
      });
    }
  }

  spawnBlownPapers(pos, count = 4) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.9, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(this.paperGeo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 10,
        0.5 + Math.random() * 1.5,
        pos.z + (Math.random() - 0.5) * 10
      );
      this.group.add(mesh);
      mesh.layers.set(1);
      this.particles.push({
        mesh,
        kind: 'paper',
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 11,
          3.5 + Math.random() * 5.5,
          (Math.random() - 0.5) * 11
        ),
        age: 0,
        maxAge: 5.0 + Math.random() * 3.0,
        drag: 1.9,
        gravity: 2.2,
      });
    }
  }

  spawnDebrisBurst(pos, colorHex, count = 24, isGlass = true) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: isGlass ? 0.12 : 0.88,
        metalness: isGlass ? 0.65 : 0.05,
        transparent: isGlass,
        opacity: isGlass ? 0.78 : 1.0,
      });
      const mesh = new THREE.Mesh(this.shardGeo, mat);
      mesh.scale.setScalar(0.6 + Math.random() * 1.5);
      mesh.position.copy(pos).add(new THREE.Vector3(
        (Math.random() - 0.5) * 3.2,
        (Math.random() - 0.5) * 3.2,
        (Math.random() - 0.5) * 3.2
      ));
      this.group.add(mesh);
      mesh.layers.set(1);
      this.particles.push({
        mesh,
        kind: 'debris',
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 11,
          2 + Math.random() * 7,
          (Math.random() - 0.5) * 11
        ),
        age: 0,
        maxAge: 4.5 + Math.random() * 2.5,
        drag: 0.15,
        gravity: 12.5,
      });
    }
  }

  findNearestBuilding(pos) {
    let best = null;
    let bestDist = Infinity;
    for (const b of this.buildings) {
      const dx = Math.max(0, Math.abs(pos.x - b.x) - b.halfW);
      const dz = Math.max(0, Math.abs(pos.z - b.z) - b.halfD);
      const d = Math.hypot(dx, dz);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  findNearestVehicle(pos, maxDist = 10) {
    let best = null;
    let bestDist = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(pos.x - v.x, pos.z - v.z);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  findNearestPole(pos, maxDist = 10) {
    let best = null;
    let bestDist = maxDist;
    for (const p of this.poles) {
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  /**
   * Reset visual damage & physics counters (used when switching material profiles or restarting)
   */
  resetDamage() {
    Object.keys(this.damageStats).forEach((k) => { this.damageStats[k] = 0; });

    for (const {mesh} of this.particles) {
      this.group.remove(mesh);
      mesh.material.dispose();
    }
    this.particles.length = 0;
    for (const b of this.buildings) {
      b.shakeTime = b.shakeAmp = b.cracks = 0;
    }
    for (const d of this.smudgeDecals) {
      this.group.remove(d);
      d.geometry.dispose();
      d.material.dispose();
    }
    this.smudgeDecals = [];

    for (const v of this.vehicles) {
      v.crushed = false;
      v.dented = false;
      v.alarmTimer = 0;
      v.suspY = 0; v.suspVel = 0;
      v.roll = 0; v.rollVel = 0;
      v.pitch = 0; v.pitchVel = 0;
      v.bodyGroup.scale.set(1, 1, 1);
      v.bodyGroup.position.y = 0;
      v.bodyGroup.rotation.set(0, 0, 0);
    }

    for (const p of this.poles) {
      p.bent = false;
      p.snapped = false;
      p.bendAngleX = p.bendAngleZ = 0;
      p.targetBendX = p.targetBendZ = 0;
      p.velX = p.velZ = 0;
      p.pivot.rotation.set(0, 0, 0);
    }

    for (const prop of this.props) {
      prop.mesh.position.copy(prop.homePos);
      prop.mesh.rotation.set(0, 0, 0);
      prop.vel.set(0, 0, 0);
      prop.angVel.set(0, 0, 0);
      prop.toppled = false;
      prop.active = false;
    }
  }

  update(dt, time) {
    // 1. Update building subtle vibrations
    for (const b of this.buildings) {
      if (b.shakeTime > 0) {
        b.shakeTime = Math.max(0, b.shakeTime - dt);
        const s = b.shakeAmp * (b.shakeTime / 0.5);
        b.mesh.position.x = b.baseX + Math.sin(time * 55) * s;
        b.mesh.position.z = b.baseZ + Math.cos(time * 48) * s;
      } else {
        b.mesh.position.x = b.baseX;
        b.mesh.position.z = b.baseZ;
      }
    }

    // 2. Update vehicle spring-damper suspensions & flashing car alarms!
    for (const v of this.vehicles) {
      // Hooke's law suspension spring + shock absorber damping
      const k = 42;
      const c = 6.5;
      v.suspVel += (-k * v.suspY - c * v.suspVel) * dt;
      v.suspY = THREE.MathUtils.clamp(v.suspY + v.suspVel * dt, -0.32, 0.25);

      v.rollVel += (-35 * v.roll - 5.5 * v.rollVel) * dt;
      v.roll += v.rollVel * dt;

      v.pitchVel += (-35 * v.pitch - 5.5 * v.pitchVel) * dt;
      v.pitch += v.pitchVel * dt;

      v.bodyGroup.position.y = v.suspY;
      v.bodyGroup.rotation.z = v.roll;
      v.bodyGroup.rotation.x = v.pitch;

      if (v.alarmTimer > 0) {
        v.alarmTimer -= dt;
        const flashOn = Math.floor(time * 6) % 2 === 0;
        v.hlLeft.material.color.setHex(flashOn ? 0xffae00 : 0x443311);
        v.hlRight.material.color.setHex(flashOn ? 0xffae00 : 0x443311);
      } else {
        v.hlLeft.material.color.setRGB(5,4.6,3.4);
        v.hlRight.material.color.setRGB(5,4.6,3.4);
      }
    }

    // 3. Update bendable streetlamps & traffic signals
    for (const p of this.poles) {
      const k = p.snapped ? 18 : 28;
      const c = 4.2;
      p.velX += (-k * (p.bendAngleX - p.targetBendX) - c * p.velX) * dt;
      p.velZ += (-k * (p.bendAngleZ - p.targetBendZ) - c * p.velZ) * dt;
      p.bendAngleX += p.velX * dt;
      p.bendAngleZ += p.velZ * dt;
      p.pivot.rotation.x = p.bendAngleX;
      p.pivot.rotation.z = p.bendAngleZ;
    }

    // 4. Update swaying street trees
    for (const t of this.trees) {
      t.velX += (-14 * t.swayX - 3.2 * t.velX) * dt;
      t.velZ += (-14 * t.swayZ - 3.2 * t.velZ) * dt;
      t.swayX = THREE.MathUtils.clamp(t.swayX + t.velX * dt, -0.35, 0.35);
      t.swayZ = THREE.MathUtils.clamp(t.swayZ + t.velZ * dt, -0.35, 0.35);
      t.canopy.rotation.z = -t.swayX + Math.sin(time * 1.6 + t.x) * 0.02;
      t.canopy.rotation.x = t.swayZ + Math.cos(time * 1.4 + t.z) * 0.02;
    }

    // 5. Update toppled dynamic street props
    for (const prop of this.props) {
      if (!prop.active) continue;
      prop.vel.y -= 13.0 * dt;
      prop.mesh.position.addScaledVector(prop.vel, dt);
      prop.mesh.rotation.x += prop.angVel.x * dt;
      prop.mesh.rotation.y += prop.angVel.y * dt;
      prop.mesh.rotation.z += prop.angVel.z * dt;

      const floorY = 0.42;
      if (prop.mesh.position.y < floorY) {
        prop.mesh.position.y = floorY;
        prop.vel.y *= -0.32;
        prop.vel.x *= 0.72;
        prop.vel.z *= 0.72;
        prop.angVel.multiplyScalar(0.68);
        if (prop.vel.lengthSq() < 0.03) {
          prop.active = false;
        }
      }
    }

    // Keep the newest bursts under sustained impacts.
    const overflow = Math.max(0,this.particles.length - 200);
    for (const {mesh} of this.particles.splice(0,overflow)) {
      this.group.remove(mesh);
      mesh.material.dispose();
    }
    // 7. Update lint, blown paper, and debris particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.group.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vel.x *= damp;
      p.vel.z *= damp;
      p.vel.y -= p.gravity * dt;
      if (p.kind === 'lint') {
        // Gentle air-current flutter
        p.vel.x += Math.sin(time * 2.5 + i) * 0.9 * dt;
        p.vel.z += Math.cos(time * 2.1 + i * 1.3) * 0.9 * dt;
        p.mesh.rotation.z += dt * 1.4;
      } else if (p.kind === 'paper') {
        p.mesh.rotation.x += dt * 3.8;
        p.mesh.rotation.y += dt * 2.6;
      } else {
        p.mesh.rotation.x += dt * 6;
        p.mesh.rotation.z += dt * 5;
      }

      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.22) {
        p.mesh.position.y = 0.22;
        p.vel.y = p.kind === 'debris' ? -p.vel.y * 0.25 : 0;
        p.vel.x *= 0.6;
        p.vel.z *= 0.6;
      }
      if (p.age > p.maxAge * 0.72 && p.mesh.material.transparent) {
        p.mesh.material.opacity = Math.max(0, 1 - (p.age - p.maxAge * 0.72) / (p.maxAge * 0.28));
      }
    }

    // 8. Update rain curtain if active
    if (this.rainPoints.visible) {
      const posAttr = this.rainPoints.geometry.getAttribute('position');
      const arr = posAttr.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 34 * dt;
        arr[i] += 2.2 * dt;
        if (arr[i + 1] < 0) {
          arr[i + 1] = 52 + Math.random() * 6;
          arr[i] = (Math.random() - 0.5) * 90;
        }
      }
      posAttr.needsUpdate = true;
    }
  }
}
