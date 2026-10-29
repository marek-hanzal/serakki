import { Effect, Exit, Scope } from "effect";
import { Container, Mesh, MeshGeometry, Shader, UniformGroup } from "pixi.js";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { AtmosphereLightVariationSchema } from "~/atmosphere/schema/AtmosphereLightVariationSchema";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";

export namespace createBoardAtmosphereOverlayFx {
	export interface Owner {
		readonly setLightingFx: (lighting: AtmosphereLighting) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const readSeededUnitFn = (seed: number) => {
	let value = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad);
	value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
	return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
};

/** Stratified centers cover the Board projection with a soft edge margin. */
const readVariationStripesFn = (settings: AtmosphereLightVariationSchema.Type, span: number) => {
	const stripes = new Float32Array(16 * 4);
	for (let index = 0; index < settings.count; index += 1) {
		const offset = index * 4;
		const seed = settings.seed + offset;
		stripes[offset] =
			((index + 0.2 + readSeededUnitFn(seed) * 0.6) / settings.count - 0.5) * span;
		stripes[offset + 1] =
			settings.width.min +
			(settings.width.max - settings.width.min) * readSeededUnitFn(seed + 1);
		stripes[offset + 2] =
			settings.intensity.min +
			(settings.intensity.max - settings.intensity.min) * readSeededUnitFn(seed + 2);
		stripes[offset + 3] = readSeededUnitFn(seed + 3) * Math.PI * 2;
	}
	return stripes;
};

const vertex = `
in vec2 aPosition;
out vec2 vWorld;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform vec4 uColor;
void main() {
  vec3 position = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(position.xy, 0.0, 1.0);
  vWorld = aPosition;
  vColor = uWorldColorAlpha * uColor;
}
`;

const fragment = `
in vec2 vWorld;
in vec4 vColor;
out vec4 finalColor;
uniform vec4 uBoard;
uniform vec4 uAmbient;
uniform vec4 uSunPose;
uniform vec4 uSunColor;
uniform vec4 uMoonPose;
uniform vec4 uMoonColor;
uniform vec4 uTwilightPose;
uniform vec4 uTwilightColor;
uniform vec4 uSoftness;
uniform vec4 uVariation;
uniform vec4 uVariationDirection;
uniform vec4 uStripes[16];
uniform vec4 uStripeShapes[16];

float band(vec2 point, vec4 pose, float softness) {
  vec2 relative = point - pose.xy;
  vec2 direction = vec2(cos(pose.z), sin(pose.z));
  float along = dot(relative, vec2(-direction.y, direction.x));
  // Static low-frequency world variation softens the band without another animation clock.
  float ripple = sin(point.x * 5.7 + point.y * 3.1) * 0.035
    + sin(point.x * 11.1 - point.y * 7.3) * 0.016;
  float distance = abs(dot(relative, direction) + ripple + sin(along * 3.4) * 0.04);
  float width = max(0.01, pose.w);
  return 1.0 - smoothstep(width * (1.0 - softness), width, distance);
}

float variationMask(vec2 point) {
  if (uVariation.y <= 0.0) return 1.0;
  vec2 relative = point - uBoard.zw / (2.0 * max(uBoard.z, uBoard.w));
  vec2 direction = uVariationDirection.xy;
  float across = dot(relative, direction);
  float along = dot(relative, vec2(-direction.y, direction.x));
  float bendPhase = along * 4.6 + relative.x * 1.1;
  float patchPhase = along * 6.8 - relative.y * 0.8;
  vec2 bendWave = vec2(sin(bendPhase), cos(bendPhase));
  vec2 patchWave = vec2(sin(patchPhase), cos(patchPhase));
  float coverage = 0.0;
  for (int index = 0; index < 16; index++) {
    if (float(index) >= uVariation.x) break;
    vec4 stripe = uStripes[index];
    vec4 shape = uStripeShapes[index];
    float bend = dot(bendWave, shape.xy) * 0.11;
    float lobe = dot(patchWave, shape.zw);
    float envelope = smoothstep(-0.8, 0.75, lobe);
    float distance = abs(across - stripe.x + bend);
    float radius = max(0.005, stripe.y * 0.5 * (0.6 + 0.4 * envelope));
    float alpha = 1.0 - smoothstep(radius * (1.0 - uVariation.z), radius, distance);
    coverage = max(coverage, alpha * stripe.z * envelope);
  }
  return mix(1.0, coverage, uVariation.y);
}

void main() {
  if (uSoftness.w < 0.5) {
    finalColor = vec4(uAmbient.rgb * uAmbient.a, uAmbient.a) * vColor;
    return;
  }
  // Both axes use one world scale, preserving the soft shape on wide and tall Boards.
  vec2 point = (vWorld - uBoard.xy) / max(uBoard.z, uBoard.w);
  float mask = variationMask(point);
  float sun = band(point, uSunPose, uSoftness.x) * uSunColor.a * mask;
  float moon = band(point, uMoonPose, uSoftness.y) * uMoonColor.a * mask;
  // Twilight colors the whole environment; moving patches add detail above its base wash.
  float twilight = uTwilightColor.a * (0.7 + 0.3 * band(point, uTwilightPose, uSoftness.z) * mask);
  vec3 color = uSunColor.rgb * sun + uMoonColor.rgb * moon + uTwilightColor.rgb * twilight;
  float alpha = clamp(sun + moon + twilight, 0.0, 1.0);
  finalColor = vec4(min(color, vec3(alpha)), alpha) * vColor;
}
`;

const wgsl = `
struct GlobalUniforms {
  uProjectionMatrix: mat3x3<f32>,
  uWorldTransformMatrix: mat3x3<f32>,
  uWorldColorAlpha: vec4<f32>,
  uResolution: vec2<f32>,
};
struct LocalUniforms {
  uTransformMatrix: mat3x3<f32>,
  uColor: vec4<f32>,
  uRound: f32,
};
struct AtmosphereUniforms {
  uBoard: vec4<f32>,
  uAmbient: vec4<f32>,
  uSunPose: vec4<f32>,
  uSunColor: vec4<f32>,
  uMoonPose: vec4<f32>,
  uMoonColor: vec4<f32>,
  uTwilightPose: vec4<f32>,
  uTwilightColor: vec4<f32>,
  uSoftness: vec4<f32>,
  uVariation: vec4<f32>,
  uVariationDirection: vec4<f32>,
  uStripes: array<vec4<f32>, 16>,
  uStripeShapes: array<vec4<f32>, 16>,
};
@group(0) @binding(0) var<uniform> globalUniforms: GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms: LocalUniforms;
@group(2) @binding(0) var<uniform> atmosphereUniforms: AtmosphereUniforms;
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) world: vec2<f32>,
  @location(1) color: vec4<f32>,
};
@vertex
fn mainVertex(@location(0) aPosition: vec2<f32>) -> VertexOutput {
  let position = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix
    * localUniforms.uTransformMatrix * vec3<f32>(aPosition, 1.0);
  return VertexOutput(vec4<f32>(position.xy, 0.0, 1.0), aPosition,
    globalUniforms.uWorldColorAlpha * localUniforms.uColor);
}
fn band(point: vec2<f32>, pose: vec4<f32>, softness: f32) -> f32 {
  let relative = point - pose.xy;
  let direction = vec2<f32>(cos(pose.z), sin(pose.z));
  let along = dot(relative, vec2<f32>(-direction.y, direction.x));
  let ripple = sin(point.x * 5.7 + point.y * 3.1) * 0.035
    + sin(point.x * 11.1 - point.y * 7.3) * 0.016;
  let distance = abs(dot(relative, direction) + ripple + sin(along * 3.4) * 0.04);
  let width = max(0.01, pose.w);
  return 1.0 - smoothstep(width * (1.0 - softness), width, distance);
}
fn variationMask(point: vec2<f32>) -> f32 {
  let variation = atmosphereUniforms.uVariation;
  if (variation.y <= 0.0) { return 1.0; }
  let board = atmosphereUniforms.uBoard;
  let relative = point - board.zw / (2.0 * max(board.z, board.w));
  let direction = atmosphereUniforms.uVariationDirection.xy;
  let across = dot(relative, direction);
  let along = dot(relative, vec2<f32>(-direction.y, direction.x));
  let bendPhase = along * 4.6 + relative.x * 1.1;
  let patchPhase = along * 6.8 - relative.y * 0.8;
  let bendWave = vec2<f32>(sin(bendPhase), cos(bendPhase));
  let patchWave = vec2<f32>(sin(patchPhase), cos(patchPhase));
  var coverage = 0.0;
  for (var index = 0; index < 16; index++) {
    if (f32(index) >= variation.x) { break; }
    let stripe = atmosphereUniforms.uStripes[index];
    let shape = atmosphereUniforms.uStripeShapes[index];
    let bend = dot(bendWave, shape.xy) * 0.11;
    let lobe = dot(patchWave, shape.zw);
    let envelope = smoothstep(-0.8, 0.75, lobe);
    let distance = abs(across - stripe.x + bend);
    let radius = max(0.005, stripe.y * 0.5 * (0.6 + 0.4 * envelope));
    let alpha = 1.0 - smoothstep(radius * (1.0 - variation.z), radius, distance);
    coverage = max(coverage, alpha * stripe.z * envelope);
  }
  return mix(1.0, coverage, variation.y);
}
@fragment
fn mainFragment(@location(0) world: vec2<f32>, @location(1) tint: vec4<f32>) -> @location(0) vec4<f32> {
  let ambient = atmosphereUniforms.uAmbient;
  if (atmosphereUniforms.uSoftness.w < 0.5) {
    return vec4<f32>(ambient.rgb * ambient.a, ambient.a) * tint;
  }
  let board = atmosphereUniforms.uBoard;
  let point = (world - board.xy) / max(board.z, board.w);
  let mask = variationMask(point);
  let sun = band(point, atmosphereUniforms.uSunPose, atmosphereUniforms.uSoftness.x) * atmosphereUniforms.uSunColor.a * mask;
  let moon = band(point, atmosphereUniforms.uMoonPose, atmosphereUniforms.uSoftness.y) * atmosphereUniforms.uMoonColor.a * mask;
  let twilight = atmosphereUniforms.uTwilightColor.a
    * (0.7 + 0.3 * band(point, atmosphereUniforms.uTwilightPose, atmosphereUniforms.uSoftness.z) * mask);
  let color = atmosphereUniforms.uSunColor.rgb * sun + atmosphereUniforms.uMoonColor.rgb * moon
    + atmosphereUniforms.uTwilightColor.rgb * twilight;
  let alpha = clamp(sun + moon + twilight, 0.0, 1.0);
  return vec4<f32>(min(color, vec3<f32>(alpha)), alpha) * tint;
}
`;

/** Owns GPU resources only. The world-space gradient follows the Board while its quad covers the view. */
export const createBoardAtmosphereOverlayFx = Effect.fn("createBoardAtmosphereOverlayFx")(
	function* ({
		application,
		container,
		readLayoutFn,
	}: {
		readonly application: PixiApplicationOwner;
		readonly container: Container;
		readonly readLayoutFn: () => SurfaceLayout;
	}) {
		const scope = yield* Scope.make();
		let closed = false;
		const closeFx = Effect.sync(() => {
			closed = true;
		}).pipe(Effect.ensuring(Scope.close(scope, Exit.void)), Effect.uninterruptible);
		return yield* Effect.gen(function* () {
			const geometry = yield* Effect.acquireRelease(
				Effect.sync(() => new MeshGeometry({})),
				(geometry) => Effect.sync(() => geometry.destroy(true)),
			);
			const passes = yield* Effect.forEach(
				[
					0,
					1,
				],
				(pass) =>
					Effect.gen(function* () {
						const uniforms = new UniformGroup({
							uBoard: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uAmbient: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uSunPose: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uSunColor: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uMoonPose: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uMoonColor: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uTwilightPose: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uTwilightColor: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uSoftness: {
								value: new Float32Array([
									1,
									1,
									1,
									pass,
								]),
								type: "vec4<f32>",
							},
							uVariation: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uVariationDirection: {
								value: new Float32Array(4),
								type: "vec4<f32>",
							},
							uStripes: {
								value: new Float32Array(16 * 4),
								type: "vec4<f32>",
								size: 16,
							},
							uStripeShapes: {
								value: new Float32Array(16 * 4),
								type: "vec4<f32>",
								size: 16,
							},
						});
						// WebGPU allocates this private UBO lazily, after Shader acquisition has completed.
						yield* Effect.addFinalizer(() =>
							Effect.sync(() => uniforms.buffer?.destroy()),
						);
						const shader = yield* Effect.acquireRelease(
							Effect.sync(() =>
								Shader.from({
									gl: {
										vertex,
										fragment,
									},
									gpu: {
										vertex: {
											source: wgsl,
											entryPoint: "mainVertex",
										},
										fragment: {
											source: wgsl,
											entryPoint: "mainFragment",
										},
									},
									resources: {
										atmosphereUniforms: uniforms,
									},
								}),
							),
							// Program caches are Pixi-owned and shared by both passes.
							(shader) => Effect.sync(() => shader.destroy()),
						);
						const mesh = yield* Effect.acquireRelease(
							Effect.sync(() => {
								const mesh = new Mesh({
									geometry,
									shader,
									eventMode: "none",
									label: pass === 0 ? "AtmosphereAmbient" : "AtmosphereBands",
								});
								mesh.blendMode = pass === 0 ? "multiply" : "screen";
								return mesh;
							}),
							(mesh) =>
								Effect.sync(() => {
									mesh.removeFromParent();
									mesh.destroy();
								}),
						);
						container.addChild(mesh);
						return {
							uniforms,
							mesh,
						};
					}),
			);
			let appliedX = Number.NaN;
			let appliedY = Number.NaN;
			let appliedWidth = Number.NaN;
			let appliedHeight = Number.NaN;
			const prepareFn = () => {
				if (closed || !container.visible) return;
				const { stage, app } = application;
				const x = -stage.x / stage.scale.x;
				const y = -stage.y / stage.scale.y;
				const width = app.screen.width / stage.scale.x;
				const height = app.screen.height / stage.scale.y;
				if (
					x !== appliedX ||
					y !== appliedY ||
					width !== appliedWidth ||
					height !== appliedHeight
				) {
					appliedX = x;
					appliedY = y;
					appliedWidth = width;
					appliedHeight = height;
					const positions = geometry.positions;
					positions[0] = positions[6] = x;
					positions[1] = positions[3] = y;
					positions[2] = positions[4] = x + width;
					positions[5] = positions[7] = y + height;
					geometry.getBuffer("aPosition").update();
				}
				const layout = readLayoutFn();
				for (const { uniforms } of passes) {
					const board = uniforms.uniforms.uBoard;
					board[0] = layout.x;
					board[1] = layout.y;
					board[2] = layout.width;
					board[3] = layout.height;
				}
			};
			yield* Effect.acquireRelease(
				application.frames.addBeforeRenderListenerFx(prepareFn),
				(removeBeforeRenderFn) => Effect.sync(removeBeforeRenderFn),
			);
			const writeColorFx = (target: Float32Array, color: number, alpha: number) =>
				Effect.sync(() => {
					target[0] = ((color >> 16) & 255) / 255;
					target[1] = ((color >> 8) & 255) / 255;
					target[2] = (color & 255) / 255;
					target[3] = alpha;
				});
			const writeBandFx = Effect.fn("BoardAtmosphereOverlay.writeBandFx")(function* (
				pose: Float32Array,
				color: Float32Array,
				band: AtmosphereLighting.Band,
			) {
				const layout = readLayoutFn();
				const extent = Math.max(layout.width, layout.height);
				pose[0] = (band.x * layout.width) / extent;
				pose[1] = (band.y * layout.height) / extent;
				pose[2] = band.angle;
				pose[3] = band.width;
				yield* writeColorFx(color, band.color, band.alpha);
			});
			let variationSettings: AtmosphereLightVariationSchema.Type | undefined;
			let variationSpan = Number.NaN;
			let baseStripes = new Float32Array(16 * 4);
			const animatedStripes = new Float32Array(16 * 4);
			const writeVariationFx = (variation: AtmosphereLighting["variation"]) =>
				Effect.sync(() => {
					const settings = variation?.settings;
					const layout = readLayoutFn();
					const angle = ((settings?.angle ?? 0) * Math.PI) / 180;
					const directionX = Math.cos(angle);
					const directionY = Math.sin(angle);
					// Project all four Board corners onto the pattern axis, using the band's world scale.
					const span =
						(Math.abs(directionX) * layout.width +
							Math.abs(directionY) * layout.height) /
						Math.max(layout.width, layout.height);
					if (settings !== variationSettings || span !== variationSpan) {
						variationSettings = settings;
						variationSpan = span;
						if (settings !== undefined)
							baseStripes = readVariationStripesFn(
								settings,
								span + settings.width.max * 0.25,
							);
						for (const { uniforms } of passes) {
							const values = uniforms.uniforms;
							values.uVariation[0] = settings?.count ?? 0;
							values.uVariation[1] = settings?.strength ?? 0;
							values.uVariation[2] = settings?.softness ?? 1;
							values.uVariationDirection[0] = directionX;
							values.uVariationDirection[1] = directionY;
							for (let index = 0; index < (settings?.count ?? 0); index += 1) {
								const offset = index * 4;
								const seedPhase = baseStripes[offset + 3];
								values.uStripeShapes[offset] = Math.cos(seedPhase);
								values.uStripeShapes[offset + 1] = Math.sin(seedPhase);
								values.uStripeShapes[offset + 2] = Math.cos(seedPhase * 1.7 + 1.2);
								values.uStripeShapes[offset + 3] = Math.sin(seedPhase * 1.7 + 1.2);
							}
						}
					}
					if (
						settings === undefined ||
						variation === undefined ||
						settings.strength === 0
					)
						return;
					for (let index = 0; index < settings.count; index += 1) {
						const offset = index * 4;
						const phase = variation.phase + baseStripes[offset + 3];
						// Every motion uses the same integer-period phase, preserving midnight continuity.
						animatedStripes[offset] =
							baseStripes[offset] + Math.sin(phase) * Math.min(0.045, span * 0.08);
						animatedStripes[offset + 1] = Math.max(
							settings.width.min,
							Math.min(
								settings.width.max,
								baseStripes[offset + 1] +
									Math.sin(phase + 1.7) *
										(settings.width.max - settings.width.min) *
										0.12,
							),
						);
						animatedStripes[offset + 2] = Math.max(
							settings.intensity.min,
							Math.min(
								settings.intensity.max,
								baseStripes[offset + 2] +
									Math.sin(phase + 3.4) *
										(settings.intensity.max - settings.intensity.min) *
										0.12,
							),
						);
						animatedStripes[offset + 3] = baseStripes[offset + 3];
					}
					for (const { uniforms } of passes)
						uniforms.uniforms.uStripes.set(animatedStripes);
				});
			return {
				setLightingFx: Effect.fn("BoardAtmosphereOverlay.setLightingFx")(function* (
					lighting: AtmosphereLighting,
				) {
					if (closed) return;
					yield* writeVariationFx(lighting.variation);
					container.visible =
						lighting.ambient.alpha +
							lighting.sun.alpha +
							lighting.moon.alpha +
							lighting.twilight.alpha >
						0;
					for (const { uniforms, mesh } of passes) {
						const values = uniforms.uniforms;
						yield* writeColorFx(
							values.uAmbient,
							lighting.ambient.color,
							lighting.ambient.alpha,
						);
						yield* writeBandFx(values.uSunPose, values.uSunColor, lighting.sun);
						yield* writeBandFx(values.uMoonPose, values.uMoonColor, lighting.moon);
						yield* writeBandFx(
							values.uTwilightPose,
							values.uTwilightColor,
							lighting.twilight,
						);
						values.uSoftness[0] = lighting.sun.softness;
						values.uSoftness[1] = lighting.moon.softness;
						values.uSoftness[2] = lighting.twilight.softness;
						mesh.visible =
							values.uSoftness[3] === 0
								? lighting.ambient.alpha > 0
								: lighting.sun.alpha +
										lighting.moon.alpha +
										lighting.twilight.alpha >
									0;
					}
				}),
				closeFx,
			} satisfies createBoardAtmosphereOverlayFx.Owner;
		}).pipe(
			Scope.provide(scope),
			Effect.onError(() => closeFx),
		);
	},
);
