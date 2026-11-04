# Native Three.js Mini study

An isolated rendering experiment for evaluating Three's native outdoor lighting,
PBR, alpha shadows and indirect illumination. It requires WebGPU, as explicitly
selected for this experiment. It changes no production renderer, dependencies,
game data, saves or gameplay. This directory is browser/repository tooling, not
an addition to the production code grammar or a second Engine.

Run `argc build-three-prototype`, then `argc preview-three-prototype`.
[Open the study](http://127.0.0.1:4187). Three.js 0.187.0 is prepared only under
`.out/three-prototype/node_modules`. Commands belong to `Argcfile.sh`;
[Development](../../wiki/_internal/engineering/development.md#threejs-rendering-study)
owns their operation. Building the study does not modify the application package
manifest or lockfile.

## Captured content

The loopback-only server captures the current Mini project and selected artwork
bytes on startup. `/manifest.json` exposes the project/media SHA-256 values and
exact Item/Material identities. Restart preview to capture newer authored data.
It serves only selected media, the Three JavaScript and the experiment files,
never the repository root. No CLI or Studio authoring operations run.

The default scene reads Board dimensions, masked cells and authored placements
from the real starting Space, together with their base Materials and source
light definitions. No live Condition, inventory or Tick evaluation occurs.
The checkerboard, cloud artwork and authored Atmosphere colors/time windows come
from Mini. Billboard canvas units use `1/sqrt(2)` world units per authored scale
to fit the reference 2:1 tile projection. Source positions and identities stay
exact. The older seven-Item wall laboratory remains available via Scene.

## Native rendering owners

- `WebGPURenderer`, standard `MeshPhysicalMaterial`/`MeshStandardMaterial`,
  ordinary alpha-tested planes, PCF cube/directional shadow maps and native
  Neutral/ACES/AgX tone mapping. No `onBeforeCompile`, custom PBR equations or
  custom shadow-sampling shader exists in this version.
- `HemisphereLight` plus `DirectionalLight` provide sky/ground fill and Sun/Moon.
  `SkyMesh` and `PMREMGenerator` supply an environment for image-based lighting.
  Source portallight hue/radius and a tunable moving coloured lamp use native
  `PointLight`. Authored source intensity is scaled into Three-relative units;
  it is not a physical-light contract shared with the Engine.
- A three-attachment native MRT holds beauty, albedo and packed normals.
  MSAA and temporal antialiasing are disabled. There is no velocity buffer or
  temporal image history. Source artwork, scalar/emission maps, cloud and
  decorative-shadow textures use single-level linear sampling without mipmaps.
  The existing DPR cap is unchanged. Native environment prefiltering and
  effect render targets retain the layouts required by their Three owners.
- Native `SSGINode` supplies screen-space indirect light and AO, with temporal
  sampling disabled and the existing sample budget retained. GI only/AO only
  modes expose actual effect outputs. Low-sample GI can show static grain.
- A separate native emission-only pass feeds `BloomNode`; bright diffuse flowers
  do not trigger global threshold bloom. This costs a scene pass rather than a
  fourth MRT attachment. No authored halo convolution/shader is copied.
- The orthographic mode uses native `GTAONode` plus environment IBL. Three's
  pinned SSGI implementation assumes a perspective camera. The default Near-iso
  mode uses a narrow 5° perspective camera to approximate the reference without
  modifying the native SSGI implementation. This is a visible design tradeoff,
  not a claim of exact isometric projection with SSGI.

## Controls and interpretation

Day/reference returns to the authored starting time. Sunset and Night lights
show the other outdoor conditions. Cycle day/night advances only the demo's
visual clock. Native GI, AO, IBL, normal/material maps, emission/bloom, shadow
softness and tone mapping can be compared independently. Controls hides the
panel and refits the Board. Orbit/zoom remain available; Reset camera returns
to the intended view. Clicking actual visible Item pixels opens an HTML modal;
foreground lab walls block picking.

This is a viability/appearance study, not a pixel clone. Remaining approximations:

- The source atmosphere is sampled at Board center; spatial sweeps and complete
  background lighting/bloom policies are not reproduced. Cloud canvases blend
  artistically. Native Sky IBL does not use that painted cloud image as radiance.
- Native normal scale combines authored strength/influence, instead of Serakki's
  separate full-vector strength and lighting-response blend. Scalar maps still
  adapt RED data/transparent neutral values into roughness G, metal B, specular A.
- Emission alpha is baked into RGB before the native emissive map. Independent
  Glow and per-Material halo radius/intensity are not reproduced by native bloom.
- SSGI uses only visible depth/normals/color. It cannot reconstruct offscreen
  occluders or a statue's volume from a flat image. It is not path-traced GI.
- Contact shadows and the Board's outer soft rim are decorative alpha-textured
  planes; they are not GI. Native shadow softness is PCF filtering, not the
  production alpha bake's Gaussian blur. Very large radii can show sampling noise.

GPU validation errors stop the demo and replace its loading overlay with the
failure. A successful browser run establishes that tested browser/adapter only;
Electron packaging and other macOS/Windows GPUs require their own checks.
The FPS display is local observational feedback, not an engine benchmark.
All browser diagnostics/screenshots remain under `.out/playwright/three-prototype`.
