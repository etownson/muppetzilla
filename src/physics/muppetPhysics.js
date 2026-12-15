/**
 * Authentic Muppet-Style Puppet Material & Contact Mechanics Physics Engine
 *
 * Models an 80-foot (24.38 m) tall hand-and-rod puppet built from real Henson-style
 * materials: reticulated open-cell polyurethane foam (Scott foam), Antron nylon fleece,
 * Dacron polyester fiberfill batting, flexible rubber/polypropylene mouthplate,
 * hollow vacuform styrene/ping-pong-ball eyes, and thin flexible arm rods.
 *
 * Contact mechanics determine actual structural stress vs. real urban material yield
 * thresholds, producing emergent physical damage (or lack thereof) that drives crowd
 * psychology and reactions.
 */

export const PUPPET_HEIGHT_FT = 80;
export const PUPPET_HEIGHT_M = 24.384; // 80 ft exact
export const AIR_DENSITY = 1.225; // kg/m^3 at sea level
export const GRAVITY = 9.81; // m/s^2

/**
 * Material profiles.
 * Default is AUTHENTIC_MUPPET. Alternate profiles let the user verify that the
 * physics engine genuinely drives damage and crowd reactions rather than scripting them.
 */
export const MATERIAL_PROFILES = {
  authentic: {
    id: 'authentic',
    name: 'Authentic Muppet Construction',
    shortName: 'Dry Polyfoam & Fleece',
    subtitle: 'Reticulated polyurethane foam shell, Antron fleece skin, Dacron poly-fil, felt jaw & hollow styrene eyes',
    // Bulk properties of an 80 ft hollow foam + poly-fil puppet (~520 m^3 enclosed volume)
    enclosedVolumeM3: 520,
    foamShellFraction: 0.22,
    foamDensityKgM3: 30, // Open-cell Scott foam: 25–35 kg/m^3
    polyfilFraction: 0.24,
    polyfilDensityKgM3: 12, // Dacron batting
    skinAreaM2: 430,
    fleeceDensityKgM2: 0.32, // Antron fleece
    hardwareMassKg: 190, // Flexible mouthplate, hollow styrene eyes, stitched buttons/buckle
    waterAbsorptionKg: 0,
    // Mechanical foam parameters
    youngsModulusKPa: 28, // Soft open-cell polyfoam ~15-60 kPa
    plateauStressKPa: 9.5, // Open-cell foam buckles at constant plateau stress!
    densificationStrain: 0.74, // Strain at which cells fully collapse
    restitution: 0.34, // Bouncy plush rebound
    dragCoeff: 1.42, // High aerodynamic drag from fuzzy Antron fleece & fur
    shedsLint: true,
    softSquishFactor: 1.0,
    isRaining: false,
    colorTint: 0xffffff,
  },
  waterlogged: {
    id: 'waterlogged',
    name: 'Rain-Soaked Muppet Foam',
    shortName: 'Waterlogged Sponge',
    subtitle: 'Open-cell reticulated foam absorbs rainwater like a giant sponge (~6.5x heavier, sags heavily)',
    enclosedVolumeM3: 520,
    foamShellFraction: 0.22,
    foamDensityKgM3: 30,
    polyfilFraction: 0.24,
    polyfilDensityKgM3: 12,
    skinAreaM2: 430,
    fleeceDensityKgM2: 0.32,
    hardwareMassKg: 190,
    waterAbsorptionKg: 27500, // ~27.5 metric tons of trapped rainwater in open-cell foam!
    youngsModulusKPa: 72, // Water-filled pores add hydraulic resistance during rapid impact
    plateauStressKPa: 38, // Hydraulic squeeze stress spikes under fast impact
    densificationStrain: 0.58,
    restitution: 0.14, // Heavy wet splat
    dragCoeff: 1.28,
    shedsLint: false,
    softSquishFactor: 0.65,
    isRaining: true,
    colorTint: 0xb8c4d0,
  },
  denseKaiju: {
    id: 'denseKaiju',
    name: 'Comparison: Solid Kaiju Flesh',
    shortName: 'Solid Flesh (1050 kg/m³)',
    subtitle: 'Control test: what if an 80 ft creature had real biological tissue & bone density (~546 tons)',
    enclosedVolumeM3: 520,
    foamShellFraction: 1.0,
    foamDensityKgM3: 1050, // Water/muscle/bone density
    polyfilFraction: 0,
    polyfilDensityKgM3: 0,
    skinAreaM2: 430,
    fleeceDensityKgM2: 0,
    hardwareMassKg: 0,
    waterAbsorptionKg: 0,
    youngsModulusKPa: 18000, // Muscle & bone stiffness
    plateauStressKPa: 4200, // No foam buckling cushion
    densificationStrain: 0.15,
    restitution: 0.08,
    dragCoeff: 0.95,
    shedsLint: false,
    softSquishFactor: 0.12,
    isRaining: false,
    colorTint: 0xffffff,
  },
};

/**
 * Real-world civil/structural yield thresholds for urban targets
 */
export const TARGET_THRESHOLDS = {
  concreteFacade: {
    label: 'Reinforced Concrete Tower',
    yieldStressKPa: 25000, // 25 MPa compressive
    crackStressKPa: 1800, // Surface spalling/cracking threshold
    minorForceKN: 450,
  },
  curtainGlass: {
    label: 'Tempered Curtain-Wall Glass',
    yieldStressKPa: 62, // Large architectural tempered pane fracture pressure
    smudgeStressKPa: 1.5, // Squeaky fleece smudge!
    minorForceKN: 85,
  },
  storefrontGlass: {
    label: 'Ground-Floor Storefront Glass',
    yieldStressKPa: 28, // Plate/laminated retail glass
    smudgeStressKPa: 1.0,
    minorForceKN: 25,
  },
  carRoof: {
    label: 'Taxi / Sedan Roof & Suspension',
    yieldStressKPa: 22, // Sheet metal roof crush threshold
    dentStressKPa: 14, // Minor dimpling
    alarmForceKN: 4.5, // Triggers car alarm & bounces shocks
    minorForceKN: 18,
  },
  lamppost: {
    label: 'Steel Streetlamp / Signal Pole',
    yieldStressKPa: 120,
    bendForceKN: 9.5, // Lateral load at 4-6m height bends pole / knocks signal askew
    snapForceKN: 48,
  },
  streetProp: {
    label: 'Cafe Umbrella / Trash Can / Kiosk',
    yieldStressKPa: 1.2,
    toppleForceKN: 0.45, // Very easy to knock over with foam or air gust!
  },
  pedestrian: {
    label: 'Pedestrian',
    injuryStressKPa: 45, // Soft pillow boop below ~15 kPa causes zero injury
    boopForceKN: 0.18, // Knocks person off balance like a giant beanbag
  },
  muppet: {
    label: 'Other 80ft Muppet',
    yieldStressKPa: 999, // Foam on foam = hilarious bounce & lint explosion
  },
};

/**
 * Compute derived physical parameters for a given material profile
 */
export function computePuppetSpecs(profileKey = 'authentic') {
  const p = MATERIAL_PROFILES[profileKey] || MATERIAL_PROFILES.authentic;
  const foamMass = p.enclosedVolumeM3 * p.foamShellFraction * p.foamDensityKgM3;
  const polyfilMass = p.enclosedVolumeM3 * p.polyfilFraction * p.polyfilDensityKgM3;
  const fleeceMass = p.skinAreaM2 * p.fleeceDensityKgM2;
  const totalMassKg = foamMass + polyfilMass + fleeceMass + p.hardwareMassKg + p.waterAbsorptionKg;
  const bulkDensity = totalMassKg / p.enclosedVolumeM3;

  // Foot ground pressure standing on one foot (~11.5 m^2 giant plush foot area)
  const footAreaM2 = 11.5;
  const staticFootPressureKPa = (totalMassKg * GRAVITY) / footAreaM2 / 1000;

  // Effective limb masses (fraction of total puppet mass)
  const fistMassKg = totalMassKg * 0.085; // Fluffy arm + hand
  const footMassKg = totalMassKg * 0.22; // Leg + weight transfer
  const torsoMassKg = totalMassKg * 0.58; // Body slam
  const kneeElbowMassKg = totalMassKg * 0.06; // Glancing plush knee/elbow clip on a streetlamp pole

  return {
    profile: p,
    totalMassKg,
    totalMassTons: totalMassKg / 1000,
    bulkDensity,
    staticFootPressureKPa,
    fistMassKg,
    footMassKg,
    torsoMassKg,
    kneeElbowMassKg,
    footAreaM2,
  };
}

/**
 * Solve a realistic soft-foam / material impact event.
 *
 * Uses open-cell elastomeric foam compression mechanics:
 *   1. Linear elastic region up to yield strain (~0.08)
 *   2. Constant-stress buckling plateau (sigma_plateau) up to densification strain
 *   3. Rapid stiffening only if kinetic energy exceeds foam's energy absorption capacity:
 *        E_absorb = sigma_plateau * A * thickness * eps_densification
 *
 * Returns exact physical stress (kPa), peak force (kN), foam compression strain (0..0.9),
 * collision duration (s), damage severity (0..1), and structured damage outcome.
 */
export function solveImpact({
  profileKey = 'authentic',
  bodyPart = 'fist', // 'fist' | 'foot' | 'torso' | 'armRod'
  targetType = 'curtainGlass',
  impactSpeedMS = 12,
  contactAreaM2 = 9.0,
  wallEdgeDistanceM = Infinity,
  hasWindows = false,
  foamThicknessM = 1.6,
}) {
  const specs = computePuppetSpecs(profileKey);
  const p = specs.profile;

  let effectiveMass = specs.fistMassKg;
  let area = contactAreaM2;
  let thickness = foamThicknessM;
  let isRigidHardware = false;

  if (bodyPart === 'foot') {
    effectiveMass = specs.footMassKg;
    area = Math.max(contactAreaM2, 11.5);
    thickness = p.id === 'denseKaiju' ? 1.1 : 2.2;
  } else if (bodyPart === 'torso') {
    effectiveMass = specs.torsoMassKg;
    // An 80ft hollow foam torso (~7.8m diameter) flattens & wraps over a huge ~48 m^2 cushion patch!
    area = Math.max(contactAreaM2, p.id === 'denseKaiju' ? 22.0 : 48.0);
    // Clip the flattened contact patch (about 5 m tall) at the facade edge.
    // The rest of the torso wraps around the corner during the rebound.
    const patchWidth = area / 5;
    area *= Math.min(1, 0.5 + Math.max(0, wallEdgeDistanceM) / patchWidth);
    thickness = p.id === 'denseKaiju' ? 1.6 : 4.8;
  } else if (bodyPart === 'knee' || bodyPart === 'armRod') {
    // Glancing plush knee/leg wrap around a thin streetlamp pole
    effectiveMass = specs.kneeElbowMassKg;
    area = p.id === 'denseKaiju' ? 1.2 : 3.2;
    thickness = p.id === 'denseKaiju' ? 0.6 : 2.6;
  }

  // Aerodynamic drag reduces effective punch speed slightly for lightweight fuzzy limbs
  const dragDecel = (0.5 * AIR_DENSITY * p.dragCoeff * area * impactSpeedMS * impactSpeedMS) / Math.max(effectiveMass, 50);
  const vEff = Math.max(1.2, impactSpeedMS - Math.min(impactSpeedMS * 0.35, dragDecel * 0.12));

  // Impact kinetic energy (Joules)
  const kineticEnergyJ = 0.5 * effectiveMass * vEff * vEff;

  let peakStressKPa = 0;
  let peakForceKN = 0;
  let foamSquishStrain = 0;
  let contactDurationS = 0.22;

  if (isRigidHardware) {
    // Thin metal arm-rod clipping a pole or awning
    contactDurationS = 0.04;
    peakForceKN = (effectiveMass * vEff) / contactDurationS / 1000;
    peakStressKPa = (peakForceKN / area);
    foamSquishStrain = 0.05;
  } else {
    // Foam plateau energy absorption capacity (Joules)
    // E_cap = (sigma_plateau_Pa) * area * thickness * densificationStrain
    const plateauPa = p.plateauStressKPa * 1000;
    const foamCapacityJ = plateauPa * area * thickness * p.densificationStrain;

    if (kineticEnergyJ <= foamCapacityJ) {
      // Impact fully absorbed inside the soft foam plateau!
      const ratio = kineticEnergyJ / Math.max(foamCapacityJ, 1);
      foamSquishStrain = Math.min(p.densificationStrain, 0.08 + ratio * (p.densificationStrain - 0.08));
      // Dynamic air-squeeze + viscous damping adds modest rate factor (~1.0 to 1.45x)
      const rateFactor = 1.0 + Math.min(0.45, vEff / 32);
      peakStressKPa = p.plateauStressKPa * Math.min(1.0, 0.45 + ratio * 0.65) * rateFactor;
      peakForceKN = peakStressKPa * area; // kPa * m^2 = kN
      const stoppingDistM = Math.max(0.15, foamSquishStrain * thickness);
      contactDurationS = Math.min(0.45, (2 * stoppingDistM) / Math.max(vEff, 0.5));
    } else {
      // Kinetic energy bottoms out the foam (happens easily for waterlogged or solid kaiju!)
      const excessEnergyJ = kineticEnergyJ - foamCapacityJ;
      foamSquishStrain = Math.min(0.92, p.densificationStrain + 0.14);
      const remainingThickness = Math.max(0.08, thickness * (1 - p.densificationStrain));
      // Stiffened post-densification modulus
      const stiffModulusKPa = p.youngsModulusKPa * 14;
      const extraStressKPa = Math.sqrt((2 * (excessEnergyJ / 1000) * stiffModulusKPa) / (area * remainingThickness));
      peakStressKPa = p.plateauStressKPa * 1.4 + extraStressKPa;
      peakForceKN = peakStressKPa * area;
      contactDurationS = Math.max(0.025, (effectiveMass * vEff) / Math.max(peakForceKN * 1000, 1));
    }
  }

  // Evaluate real-world structural outcome against target thresholds
  let damageLevel = 0; // 0 = none, 0.05..0.3 = minor cosmetic/alarm/clutter, 0.3..0.7 = moderate, 0.7..1.0 = severe structural
  let outcomeCode = 'HARMLESS_SQUISH';
  let summary = '';
  let structuralBroken = false;
  let alarmTriggered = false;
  let lintShedKg = p.shedsLint ? Math.min(2.8, 0.18 + (kineticEnergyJ / 15000) * 0.45) : 0;

  // A glazed masonry bay can lose its windows while the surrounding wall holds.
  const panesOnly = hasWindows && targetType === 'concreteFacade'
    && peakStressKPa < TARGET_THRESHOLDS.concreteFacade.crackStressKPa
    && peakStressKPa >= TARGET_THRESHOLDS.curtainGlass.yieldStressKPa;
  if (panesOnly) targetType = 'curtainGlass';
  const thresh = TARGET_THRESHOLDS[targetType] || TARGET_THRESHOLDS.curtainGlass;
  if (targetType === 'concreteFacade') {
    if (peakStressKPa >= thresh.crackStressKPa) {
      damageLevel = Math.min(1.0, (peakStressKPa / thresh.crackStressKPa) * 0.55);
      structuralBroken = true;
      outcomeCode = 'CONCRETE_SHATTER';
      summary = `Cracked concrete facade (${peakStressKPa.toFixed(0)} kPa) — debris falling!`;
    } else {
      damageLevel = 0;
      outcomeCode = 'HARMLESS_SQUISH';
      summary = `0% damage — foam squished ${(foamSquishStrain * 100).toFixed(0)}% (${peakStressKPa.toFixed(1)} kPa vs ${thresh.yieldStressKPa.toLocaleString()} kPa concrete)`;
    }
  } else if (targetType === 'curtainGlass' || targetType === 'storefrontGlass') {
    if (peakStressKPa >= thresh.yieldStressKPa) {
      damageLevel = Math.min(1.0, 0.5 + (peakStressKPa - thresh.yieldStressKPa) / (thresh.yieldStressKPa * 2));
      structuralBroken = true;
      outcomeCode = 'GLASS_SHATTER';
      summary = panesOnly ? `Windows shattered at ${peakStressKPa.toFixed(1)} kPa. Masonry held.`
        : `Shattered glass (${peakStressKPa.toFixed(1)} kPa > ${thresh.yieldStressKPa} kPa yield)!`;
    } else {
      damageLevel = 0.01;
      outcomeCode = 'GLASS_SMUDGE';
      summary = `0% broken — squeaky fleece smudge (${peakStressKPa.toFixed(1)} kPa vs ${thresh.yieldStressKPa} kPa glass)`;
    }
  } else if (targetType === 'carRoof') {
    if (peakStressKPa >= thresh.yieldStressKPa) {
      damageLevel = Math.min(1.0, 0.65 + (peakStressKPa - thresh.yieldStressKPa) / 50);
      structuralBroken = true;
      alarmTriggered = true;
      outcomeCode = 'CAR_CRUSHED';
      summary = `Car roof crushed (${peakStressKPa.toFixed(1)} kPa > ${thresh.yieldStressKPa} kPa sheet steel)!`;
    } else if (peakStressKPa >= thresh.dentStressKPa) {
      damageLevel = 0.22;
      alarmTriggered = true;
      outcomeCode = 'CAR_DENTED';
      summary = `Hood dimpled & alarm blaring (${peakStressKPa.toFixed(1)} kPa)`;
    } else if (peakForceKN >= thresh.alarmForceKN) {
      damageLevel = 0.03;
      alarmTriggered = true;
      outcomeCode = 'CAR_BOUNCED';
      summary = `0% crushed — suspension bounced & alarm tripped (${peakStressKPa.toFixed(1)} kPa / ${(peakStressKPa * 0.145).toFixed(2)} PSI)`;
    } else {
      damageLevel = 0;
      outcomeCode = 'HARMLESS_SQUISH';
      summary = `Soft fleece brush (${peakStressKPa.toFixed(1)} kPa) — car untouched`;
    }
  } else if (targetType === 'lamppost') {
    if (peakForceKN >= thresh.snapForceKN) {
      damageLevel = 0.85;
      structuralBroken = true;
      outcomeCode = 'POLE_SNAPPED';
      summary = `Snapped steel lamppost (${peakForceKN.toFixed(0)} kN lateral impulse)!`;
    } else if (peakForceKN >= thresh.bendForceKN) {
      damageLevel = 0.18;
      outcomeCode = 'POLE_BENT';
      summary = `Bent streetlamp askew (${peakForceKN.toFixed(1)} kN) — sparks/flicker`;
    } else {
      damageLevel = 0;
      outcomeCode = 'POLE_WOBBLED';
      summary = `Streetlamp swayed harmlessly (${peakForceKN.toFixed(1)} kN)`;
    }
  } else if (targetType === 'streetProp') {
    if (peakForceKN >= thresh.toppleForceKN) {
      damageLevel = 0.08;
      outcomeCode = 'PROP_TOPPLED';
      summary = `Sent sidewalk umbrella/trash tumbling (${peakForceKN.toFixed(1)} kN)`;
    } else {
      damageLevel = 0;
      outcomeCode = 'HARMLESS_SQUISH';
      summary = `Bumped street furniture softly`;
    }
  } else if (targetType === 'pedestrian') {
    if (peakStressKPa >= thresh.injuryStressKPa) {
      damageLevel = 0.95;
      structuralBroken = true;
      outcomeCode = 'PEDESTRIAN_INJURED';
      summary = `Severe blunt impact (${peakStressKPa.toFixed(1)} kPa) — mass panic!`;
    } else {
      damageLevel = 0.0;
      outcomeCode = 'PILLOW_BOOP';
      summary = `Harmless pillow boop (${peakStressKPa.toFixed(1)} kPa) — tumbled onto sidewalk covered in lint!`;
    }
  } else if (targetType === 'muppet') {
    damageLevel = 0.02;
    outcomeCode = 'MUPPET_BOUNCE';
    summary = `Giant foam-on-foam FWOMP (${peakStressKPa.toFixed(1)} kPa) — huge lint cloud & eye wobble!`;
  }

  // How terrifying it *looks* visually (based on 80ft scale & velocity) vs actual damage
  const visualSpectacle = Math.min(1.0, (vEff / 14) * (bodyPart === 'torso' ? 1.0 : 0.85));

  return {
    profileKey,
    bodyPart,
    targetType,
    targetLabel: panesOnly ? 'Masonry Tower Windows' : thresh.label,
    yieldStressKPa: thresh.yieldStressKPa,
    effectiveMassKg: effectiveMass,
    impactSpeedMS: vEff,
    kineticEnergyKJ: kineticEnergyJ / 1000,
    peakStressKPa,
    peakForceKN,
    foamSquishStrain,
    contactDurationS,
    damageLevel,
    structuralBroken,
    panesOnly,
    alarmTriggered,
    outcomeCode,
    summary,
    lintShedKg,
    visualSpectacle,
  };
}

/**
 * Compute street-level aerodynamic gust speed (m/s) created by a swinging 80ft puppet limb or torso.
 * Real giant fuzzy puppets displace massive air volumes!
 */
export function computeAirGustMS(limbSpeedMS, distanceM, profileKey = 'authentic') {
  const p = MATERIAL_PROFILES[profileKey] || MATERIAL_PROFILES.authentic;
  const falloff = 1 / (1 + (distanceM / 14) ** 2);
  return Math.min(18, limbSpeedMS * p.dragCoeff * 0.62 * falloff);
}
