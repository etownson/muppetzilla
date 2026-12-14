# Muppetzilla — Midtown Clash

Barnaby and Growlda are two 80-foot puppets fighting in a Midtown intersection at dusk. The simulation runs continuously. Pick the next move, take over the camera, or compare the same stunt with different materials.

## Run locally

From the project root, run `python3 -m http.server 8080 --bind 127.0.0.1` and open [the simulation](http://127.0.0.1:8080/). Use a WebGL 2 browser with network access for the pinned Three.js modules from jsDelivr. No build step is needed.

## Controls

| Input | Action |
| --- | --- |
| 1–6 | Hurl, tackle, body slam, uppercut, dropkick, stomp |
| M | Toggle sound. Starts muted. |
| Space | Pause or resume |
| S | Cycle through 1×, 0.5×, 0.25× and 1.5× |
| C | Cycle through director, street, rooftop and helicopter cameras |
| Drag, scroll or pinch | Orbit or zoom. Choose Director to resume automatic framing. |
| H | Hide or restore controls |
| L | Open the physics lab for materials, damage, crowd reactions and optional impact labels |
| Escape | Close menus and restore controls |

Moves selected in midair wait for recovery. The last selection wins. Changing materials clears accumulated damage and requests a tower throw.

## How it works

The fights mix choreographed windups and releases with a 90 Hz simulation of gravity, drag, rotation, rebound and damped springs. Two-bone inverse kinematics keeps the supporting sneaker fixed in world space and guides punches toward the moving face or tower corner. A punch triggers when the target point enters the posed palm. Landings use simplified shapes around the articulated body and shoes. The lab uses approximate contact areas, masses and failure thresholds for entertainment. Its readings are illustrative.

The stage uses procedural surfaces, individual fleece fibers, planar reflections, lit interiors and 420 instanced pedestrians. A Web Audio score, stereo impacts, alarms and echoes are generated locally.

## Checks

Open [the browser smoke test](http://127.0.0.1:8080/tests/smoke.html) to simulate 42 actions across three profiles, including the automatic tower punch. The test checks impact events, punch contact on both surfaces, planted shoe drift, recovery and finite positions. A 34-second offline stereo render checks peak levels through overlapping landings and compares the stomp with the preceding music. The test ends with `PASS` on success.
