# Wondersky · Trail Journal

Start on the west bank and follow the gold diamond to Willow Bend. Walk within four metres of the flag to survey it. You can explore the whole valley in any order, including after the final flag. The playable terrain spans roughly 1.95 × 1.46 km.

Open the map with M to travel to Starter Valley (8) or Ancient Highlands (9). Cross the arched bridge to the chalets, then follow the west road through Elk Meadow. The stone stairs lead up to the abbey courtyard. Turn right through the gap halfway up the stairs to reach the aqueduct. The eastern staircase descends to the meadow.

## Scenic stops

Open **M** and choose one of the three teal markers, then select **Visit**. Clover Mill overlooks the chalets, the Sun Garden stands among the flowers in Elk Meadow, and Tidewatch sits on an island south of Saltwind Point. At dusk the lighthouse beam sweeps across the sea. You can also swim there from the shore.

Visiting a scenic stop ends loop guidance and keeps the current survey progress. The three stops are separate from the twelve flags.

## Icefall loop

Open the map and select **Start Icefall loop**, or open `/?loop=1`. Cross the bridge east from Starter Valley and follow the amber posts and compass diamond uphill. At the Icefall Pass flag, continue east to the timber deck. Between the poles, press **G** or tap **Glide**. Release movement to fly straight over the lake. The glider folds on landing. If you fall short, swim east to the meadow. Approach the flag on foot beside the cabin to survey Glacial Basin (10). Follow teal posts downhill and cross the bridge west to finish in the village.

The guided hike starts at 14:30 in clear weather and slows the day cycle to keep the route visible. You can still change time and weather in the pause menu. Tracking another flag, travelling or returning to the riverbank ends guidance. Surveyed flags persist across restarts.

## Blackpine loop

Open **M → Start Blackpine loop** or launch `/?loop=2`. Cross the village bridge, turn southeast and follow red posts through Blackpine Forest. Cross the 80 m timber trestle and climb the temple stairs to flag 11. From the overlook, take the marked switchbacks down to the north beach. Swim south under the two archways to flag 12 on the bell tower island. With sound enabled the bell rings as you reach the flag. Follow the gold posts west across the 156 m stone causeway, along the shore and over the village bridge to complete the loop.

Both guided loops can be replayed with flags already surveyed. You can switch loops from the map or use **Go to trailhead** for a shorter visit to either new flag.

## Play

Open the standalone `Wondersky-Game.html` or extract the play ZIP and open `index.html` in a recent browser with WebGL 2 and hardware acceleration. The single file contains the game, compressed textures, terrain and audio synthesis. It needs JavaScript and the browser's DecompressionStream API. Some phone file viewers disable scripts. Use a full browser if your device offers that option.

| Action | Keyboard and mouse | Touch |
|---|---|---|
| Move | W A S D | Left stick |
| Turn and tilt | Click the landscape once, then move the mouse. Esc releases the cursor. Drag or use arrow keys if mouse lock is unavailable. | Swipe the landscape in the direction you want to look |
| Sprint | Hold Shift | Steer with the left stick and tap the sprint button to toggle sprint |
| Walk slowly or sneak while crouched | Hold X while moving | Move the stick partway |
| Hop or jump higher | Tap or hold Space | Tap or hold the up arrow |
| Slide when running, crouch when slow | C or Ctrl | Sliding figure |
| Climb a steep hill | Hold a movement key uphill | Push the stick uphill |
| Climb a short ledge | Move toward it and press Space | Move toward it and tap jump |
| Grab a higher ledge | Jump toward a flat lip and keep moving toward it | Jump and hold the stick toward the lip |
| Pull up or drop while hanging | Space to pull up, C or Ctrl to drop | Tap Pull up or Drop |
| Launch or fold the paraglider | G | Glide or Fold |
| Steer in flight | A / D to bank, W / S to speed up or slow down | Left stick |
| Set time and weather | Esc, then Time and Weather | Pause, then Time and Weather |
| Import a GLB or return to Mixamo | Esc and choose a character | Pause and choose a character |
| Swim | Walk into deep water | Walk into deep water |
| Trail map | M or click the objective | Map icon or objective |
| Wind, waves, footsteps and storms | V | Speaker icon |
| Show or hide the FPS counter | F | Pause and select Show FPS |
| Pause or resume | Esc | Pause or close button |

**Climbing stamina.** Sprinting up a rock face uses stamina faster. Stop to recover, or descend. At zero stamina the climber rests until the meter reaches 30%. Hanging from a ledge drains grip continuously, so pull up before the meter runs out.

Try the waist-high grass beside the riverbank fence or around the pines in Elk Meadow. Walk through it to part the stems, then sprint and slide to leave a wider track. Grass and flowers spring back after you pass. Low branches flex on contact and tree trunks block movement.

**First flight.** Open the map, select Icefall Pass and choose **Go to trailhead**. Face downhill and use **Glide**. The same prompt appears at steep drops and during high falls elsewhere in the valley. Release the stick to glide straight. You can look around independently while flying. The wing folds on landing or water entry. Folding early puts you in free fall. You can reopen with enough height left.

**Sky and weather.** A day takes 12 minutes of unpaused play. The clock starts at 16:45. The pause menu lets you skip ahead or back and choose clear skies, rain, a thunderstorm, snow or fog. The clock keeps moving after you resume. Select **Automatic** to return to changing conditions. These choices last until you reload.

On level ground, sprint reaches 7 m/s in about a third of a second. Allow about 1.76 m to stop from full speed. Tap jump for a 0.68 m hop. Hold it for about 1.19 m from standing or 1.50 m while sprinting. Your approach speed carries into a jump, with limited midair steering. Landing costs some speed.

Sprint for as long as you like. Start a slide on a downhill stretch and press jump to carry speed into the air. Press jump up to 160 ms before landing to queue another jump. You also have about 85 ms to jump after leaving a ledge. A slide carries momentum downhill. On steep slopes the character uses both hands to climb. Release movement to hold your position, or keep moving to walk over the crest. For a mantle, find a steep rise of about 1–2 metres with a flat top on the terrain. Large decorative boulders use separate collision geometry.

The red Mixamo character is the default player. After importing a different model, choose **Return to Mixamo** in the pause menu to restore the original player. **Use my character · GLB** opens a local file picker. Select a self-contained, uncompressed Y-up humanoid GLB under 48 MB with standard Mixamo joint names, including hands and feet. The game retargets the movement to its skeleton for this session. Your file stays on your device. Bone orientation, model proportions and extra clothing rigs vary, so some models can clip. This importer accepts 3D models only.

Use **Track flag** for directions or **Go to trailhead** to start a short hike near a flag. The map marks your position in orange. The compass diamond points toward the selected flag even when it is behind you. Distances measure horizontal separation. Sprint for a faster climb.

The game saves surveyed flags and your selected destination in browser storage if available. Free exploration starts at the riverbank. Clearing site data removes progress. Saving in local files depends on your browser. The pause menu lets you return to the riverbank or start a new survey after discovering all twelve flags.

## Run from source

Install Node.js 22.12 or later. From the project directory, run the following commands.

```sh
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000/). The source build uses the full-size maps. Run `npm run build` to produce `dist/` for hosting over HTTP at the site root. Run `npm run offline` with Python 3, NumPy and Pillow installed to regenerate the single-file version. The packer preserves all elevation samples and re-encodes images as WebP.

Run `npm test` for the physics checks, including 400 seeded runs on the actual terrain. These run without a server or browser.

To test the routes with the dev server running, run `node tools/routes.mjs`. This drives the character to each goal, verifies the saved result, checks jumping and swimming, and walks the Blackpine loop and captures twelve trailheads under `checks/game/`. Set `CHROMIUM` to your Chromium executable if it is outside `/usr/bin/chromium`.

Run `node tools/motion.mjs` against the dev server for Mixamo, jumps, slides, sustained sprinting, a terrain mantle, a full day of weather and keyboard and touch paragliding. Run `node tools/character.mjs` for pose, lighting and water captures in `checks/character/`. Run `node tools/model-test.mjs` for a generated GLB joint test. After building the offline game, run `node tools/offline-test.mjs` for touch and save checks in Chromium with external requests disabled.

## Graphics and performance

Open Pause → Graphics to check internal resolution, rendering mode, average frame time, draw calls and triangles across all passes. Choose a preset and use **Apply and restart game** to reload. Surveyed flags are saved locally. Restarting resets the player position. The selection is stored locally. A `quality` query parameter takes precedence over the saved setting.

| Preset | Render scale | Water and shadows |
| --- | --- | --- |
| Auto | 60–100% | Starts with Low detail on detected software renderers or touch devices, otherwise Medium. Adjusts resolution based on recent frame times. |
| High | Original | Full reflections, detailed foliage and animated character shadow |
| Medium | 90% | Smaller reflections, reduced shadow maps and animated character shadow |
| Low | 75% | Sky tint on water, soft contact shadow and reduced vegetation |
| Potato | 55% | Same effects as Low, with lower geometry and shadow budgets |

Scales apply to the device pixel ratio capped at 2 and a pixel budget of 2.6 million on desktop or 1.2 million on touch. High retains the original minimum ratio of 1. High requests MSAA. Other presets use alpha cutouts on foliage. The HUD always uses the display resolution.

## Rendering checks

Measure browser frame cadence on the riverbank with a stationary camera and while turning. Run the builds separately on the same machine. Each view warms up for five frames and advances simulation by a fixed 1/60 s per rendered frame. For a longer run increase the last argument equally for all versions. Captures happen outside the timed intervals. The report checks the device, viewport, frame count and camera matrices before comparing. Software-rendered results are specific to the host.

```sh
node tools/frame-bench.mjs http://localhost:3036/ checks/before 640 8
node tools/frame-bench.mjs 'http://localhost:3000/?quality=high' checks/high 640 8
node tools/frame-bench.mjs 'http://localhost:3000/?quality=low' checks/low 640 8
node tools/frame-bench.mjs 'http://localhost:3000/?quality=medium' checks/medium 640 8
node tools/compare-frames.mjs checks/before checks/high checks/low checks/medium
```

Open `checks/medium/comparison.html` to compare screenshots at the same display size. For the separate synchronized vegetation test below, the default preset is High to match the original resolution.

### River Valley benchmark

One run using Chromium with SwiftShader, a 640 × 360 viewport and eight timed frame intervals per view gave the following results. The baseline is commit `42b3786`. Each run used identical camera matrices and the same asset files. Frame times varied considerably on the shared CPU. Treat the FPS values as observations from this short run. Triangle counts include all shadow and reflection passes.

| Version | Render size | Still FPS | Turning FPS | Still triangles/frame | Turning triangles/frame |
| --- | --- | ---: | ---: | ---: | ---: |
| Original | 640 × 360 | 0.104 | 0.235 | 1,005,204 | 1,403,816 |
| High | 640 × 360 | 0.309 | 0.155 | 936,912 | 1,276,153 |
| Medium | 576 × 324 | 0.501 | 0.463 | 724,685 | 582,650 |
| Low | 480 × 270 | 0.305 | 0.771 | 578,633 | 394,308 |

High matched every RGB pixel of both baseline captures, though turning was slower. Medium kept the bridge reflection and animated shadow while making foliage edges slightly coarser. Low had the fewest triangles, dropped the detailed bridge reflection and used a contact shadow. For device-specific results check the pause panel and FPS meter on the target hardware.

### Additional checks

Run `node tools/stream-test.mjs` with the dev server on port 3000 to exercise camera rotation, fast travel and sprinting. It checks that terrain and grass use worker results, that queued cells intersect the camera view and that each grass root appears in only one draw batch. The worker preloads neighbouring cells within the camera view. A cache miss builds the same seeded geometry immediately, which can still cause a hitch on a long teleport.

Grass uses the same root layout across distance bands within a preset. Each visible root closer than 5 m uses 8–12 curved blades depending on the preset and device. They flatten into a single textured card by 5 m. Card density starts decreasing at 15 m. The last 4% of candidate roots fade between 35 and 65 m, leaving the terrain shader to supply meadow colour beyond 65 m.

Open `/?webgpu=1` to preview GPU grass selection or run `node tools/stream-test.mjs --webgpu` on a WebGPU-capable Chromium installation. The preview uses streamed grass roots, compute culling and an indirect draw. It shows simplified blades in a separate canvas. Terrain occlusion, lighting, shadows and the game still use WebGL 2.

To compare two running Vite builds, put the baseline on port 3036 and the candidate on port 3000. Use matching assets and set `CHROMIUM` as above. The following run alternates the build order over 12 views with 24 ticks at 1280 × 720 or the corresponding portrait resolution.

```sh
node tools/vegetation-bench.mjs http://localhost:3036/ checks/ref 24 1280 http://localhost:3000/ checks/current
python tools/compare-vegetation.py checks/ref checks/current
```

Open `checks/current/comparison.html` for the paired images and timings. The comparison requires Pillow and NumPy and verifies both camera matrices. Add `--exact` to the Python command to fail on any RGBA difference. GPU timings depend on WebGL timer query support. Synchronized samples include a blocking readback and cannot measure live FPS.

## Inside the game

The default rig, 18 Mixamo animations and three custom paraglider clips are bundled in `public/maps/Mixamo.glb`. The two wall climbs come from `tools/animations/`. Put the remaining FBX files in `../assts/` and run `node tools/mixamo.mjs` to rebuild. The two Start Walking exports share one clip. The seated gliding loop and its two steering variants are generated by `tools/paraglide.mjs`. The build skips Flying and Run To Dive. The game controls travel, blends between actions and synchronizes the stride with speed. The original joint rotations stay in the GLB. The player darkens in rain and water. The game uses the animated mesh to cast shadows and draw reflections. The legs bend to absorb landings. Footfalls follow the stride, with separate slide and landing sounds. Nearby trunks and large boulders have collision volumes. A glancing contact preserves motion along the surface. Terrain tiles preserve their shared edges while changing resolution. Distant vegetation uses camera-facing cards. Reflections update less frequently when the camera is still. Auto adjusts the renderer pixel ratio over time. Fixed presets recalculate it on resize. The main camera can reject fully hidden groups behind terrain ridges. Reflections and shadows use their own frusta. Regional shadow maps are allocated on demand and reused while the sun stays within the existing update threshold.

[Epic’s movement guide](https://dev.epicgames.com/documentation/en-us/fortnite-creative/player-movements-in-fortnite-creative) informed the movement choices. The speeds and animation curves are specific to this game.

The world has finite boundaries. Close-up foliage, the cel-shaded player and the simplified shadows can look stylized. The camera can shift abruptly near very steep cliffs. The original landscape film and photographic comparison rounds predate the playable character.

## Credits

- Three.js under the MIT license. The world uses WebGL 2 and custom GLSL. [Three.js](https://threejs.org/)
- Prasenjit Nayak’s world-taste kit supplied the seeded math helpers, camera hook, browser checker and rendering recipes. I adapted the WebGPU valley approach for WebGL 2 and CPU-based verification. [Skill](https://github.com/StarKnightt/world-taste) · [MIT license](src/LICENSE)
- Elevation data from Mapzen Terrain Tiles via AWS, Terrarium zoom 12, x 2136–2141, y 1446–1450. The fictional geography combines distorted samples and procedural features. Mapzen aggregates open sources including NASA SRTM and EU-DEM. [Dataset and source licenses](https://registry.opendata.aws/terrain-tiles/) · [Attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)
- Poly Haven CC0 panorama and diffuse textures, plus matching normal maps for rock, forest ground, gravel and bark. [Kloppenheim 06 Pure Sky](https://polyhaven.com/a/kloppenheim_06_puresky) · [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02) · [Rock Face 03](https://polyhaven.com/a/rock_face_03) · [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) · [Gravelly Sand](https://polyhaven.com/a/gravelly_sand) · [Willow bark](https://polyhaven.com/a/bark_willow) · [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02) · [License](https://polyhaven.com/license)
- Fir and grass atlases, boulder geometry, ripple maps and synthesized audio were made for this project.
