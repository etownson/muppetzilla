# Muppetzilla

An interactive 3D browser scene built with Three.js where two **80-foot (24.38 m)** Muppet-style puppets fight and rampage through a busy downtown intersection — with real reticulated polyurethane foam, Antron fleece, and poly-fil contact mechanics determining actual urban damage and driving the reactions of 420 pedestrians.

## Run Locally

No build step or dependencies required:

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080) in your browser.

## Highlights

- **Authentic Muppet Physics (`src/physics/muppetPhysics.js`)**: Models 80-foot hollow open-cell polyfoam + Antron fleece + poly-fil puppets (~5.3 metric tons, ~10.2 kg/m³, 9.5 kPa foam buckling plateau) against real concrete, glass, car roof, and steel pole yield thresholds.
- **Material Profile Lab**: Compare **Authentic Muppet Foam** against **Rain-Soaked Sponge Foam** (~32.8 tons) and **Solid Kaiju Flesh** (~546 tons) to see the physics engine dynamically change structural damage and crowd behavior.
- **Emergent Crowd Psychology (`src/crowd/crowdSystem.js`)**: 420 articulated instanced pedestrians react dynamically to observed physics outcomes, shifting from **Fleeing** → **Confused** → **Filming** → **Cheering**.
- **Procedural PBR City & Web Audio**: Procedural skyscraper/storefront/asphalt/Antron-fleece textures, live spring-suspension vehicles with car alarms, bendable streetlamps, lint fallout, and procedural Web Audio sound effects.
