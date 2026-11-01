import { createAtmosphereShadowHandoffFx } from "~/tile-rendering/fx/createAtmosphereShadowHandoffFx";
import { Effect, Exit, Scope } from "effect";
import {
	Buffer,
	BufferUsage,
	BufferImageSource,
	Container,
	Matrix,
	Mesh,
	MeshGeometry,
	RenderTexture,
	Shader,
	Sprite,
	State,
	Texture,
	UniformGroup,
} from "pixi.js";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { PointLight } from "~/lighting/type/PointLight";
import type { ShadowOffsetSchema } from "~/lighting/schema/ShadowOffsetSchema";
import type { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import { readShadowFillFn } from "~/lighting/fn/readShadowFillFn";
import { readShadowPoseFn } from "~/lighting/fn/readShadowPoseFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";

export namespace createLightFieldFx {
	/** One ready physical image; the key is its retained visual slot and ownerId excludes its own light. */
	export interface Caster {
		readonly key: object;
		readonly ownerId: IdSchema.Type;
		readonly x: number;
		readonly y: number;
		readonly size: number;
		/** Image placement is separate from the Item center used for light direction. */
		readonly imageX: number;
		readonly imageY: number;
		readonly alpha: number;
		readonly primary: Texture;
		readonly offset?: ShadowOffsetSchema.Type;
	}
	/** Viewport dimensions are CSS pixels; source/caster positions use cells, caster size uses world pixels. */
	export interface Frame {
		readonly width: number;
		readonly height: number;
		readonly resolution: number;
		readonly cellSize: number;
		readonly board: {
			readonly x: number;
			readonly y: number;
			readonly width: number;
			readonly height: number;
		};
		/** Current Board world-to-canvas similarity transform, read before the native render. */
		readonly camera: {
			readonly a: number;
			readonly b: number;
			readonly c: number;
			readonly d: number;
			readonly tx: number;
			readonly ty: number;
		};
		readonly sources: readonly PointLight[];
		readonly casters: readonly Caster[];
		readonly lighting: {
			/** Side-by-side RGBA planes: ambient RGB/ceiling, then saturation/shadow capacity/bloom in RGB. */
			readonly shadowProgress?: number;
			readonly ground: Float32Array;
			readonly bodyKey: readonly number[];
			readonly policyKey: readonly unknown[];
			readonly size: number;
			readonly sampleFn: (x: number, y: number) => AtmosphereLighting;
		};
	}
	export interface Owner {
		readonly container: Container;
		/** Borrowed only while this owner lives; the atmosphere bloom reads the same upload. */
		readonly atmosphereSource: BufferImageSource;
		readonly captureFx: Effect.Effect<void>;
		readonly updateFx: (frame: Frame) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

interface ReceiverLighting {
	readonly x: number;
	readonly y: number;
	readonly ambientColor: number;
	readonly ambientIntensity: number;
	readonly capacity: number;
	readonly fills: ReadonlyMap<string, number>;
	readonly bodies: readonly BodyShadowSchema.Type[];
}

const vertex = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vPosition;
out vec2 vCell;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform vec4 uColor;
void main() {
  vec3 position = uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4((uProjectionMatrix * position).xy, 0.0, 1.0);
  vPosition = position.xy;
  vCell = aUV;
  vColor = uWorldColorAlpha * uColor;
}
`;
const wgslVertex = `
struct GlobalUniforms {
  uProjectionMatrix: mat3x3<f32>,
  uWorldTransformMatrix: mat3x3<f32>,
  uWorldColorAlpha: vec4<f32>,
  uResolution: vec2<f32>,
};
struct LocalUniforms { uTransformMatrix: mat3x3<f32>, uColor: vec4<f32>, uRound: f32, };
@group(0) @binding(0) var<uniform> globalUniforms: GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms: LocalUniforms;
struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) pixel: vec2<f32>,
  @location(1) color: vec4<f32>,
  @location(2) cell: vec2<f32>,
};
@vertex
fn mainVertex(@location(0) aPosition: vec2<f32>, @location(1) aUV: vec2<f32>) -> VertexOutput {
  let p = globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix * vec3<f32>(aPosition, 1.0);
  return VertexOutput(vec4<f32>((globalUniforms.uProjectionMatrix * p).xy, 0.0, 1.0), p.xy,
    globalUniforms.uWorldColorAlpha * localUniforms.uColor, aUV);
}
`;
const fieldVertex = vertex
	.replace(
		"out vec2 vPosition;",
		"in vec4 aSource; in vec4 aSourceColor; out vec4 vSource; out vec4 vSourceColor; out vec2 vPosition;",
	)
	.replace(
		"vPosition = position.xy;",
		"vPosition = position.xy; vSource = aSource; vSourceColor = aSourceColor;",
	);
const fieldWgslVertex = wgslVertex
	.replace(
		"@location(2) cell: vec2<f32>,",
		"@location(2) cell: vec2<f32>, @location(3) source: vec4<f32>, @location(4) sourceColor: vec4<f32>,",
	)
	.replace(
		"@location(1) aUV: vec2<f32>)",
		"@location(1) aUV: vec2<f32>, @location(2) aSource: vec4<f32>, @location(3) aSourceColor: vec4<f32>)",
	)
	.replace(
		"globalUniforms.uWorldColorAlpha * localUniforms.uColor, aUV);",
		"globalUniforms.uWorldColorAlpha * localUniforms.uColor, aUV, aSource, aSourceColor);",
	);
const accumulationFragment = `
in vec2 vPosition;
out vec4 finalColor;
in vec4 vSource;
in vec4 vSourceColor;
uniform vec4 uViewport;
uniform sampler2D uMask;
void main() {
  vec2 delta = vPosition - vSource.xy;
  float squared = dot(delta,delta) / (uViewport.w * uViewport.w);
  float normalized = clamp(dot(delta,delta) / (vSource.z * vSource.z),0.0,1.0);
  float window = 1.0 - normalized * normalized;
  float falloff = window * window / (1.0 + squared);
  float shadow = uViewport.z * clamp(texture(uMask, clamp(vPosition / uViewport.xy, vec2(0.0), vec2(1.0))).r, 0.0, 1.0);
  vec3 energy = vSourceColor.rgb * vSource.w * falloff * (1.0 - 0.8 * shadow);
  finalColor = vec4(energy, dot(energy,vec3(0.2126,0.7152,0.0722)) * vSourceColor.a);
}
`;
const accumulationWgsl = `${fieldWgslVertex}
struct FieldUniforms { uViewport: vec4<f32>, };
@group(2) @binding(0) var<uniform> fieldUniforms: FieldUniforms;
@group(2) @binding(1) var uMask: texture_2d<f32>;
@group(2) @binding(2) var uSampler: sampler;
@fragment
fn mainFragment(@location(0) pixel: vec2<f32>, @location(1) color: vec4<f32>, @location(3) source: vec4<f32>, @location(4) sourceColor: vec4<f32>) -> @location(0) vec4<f32> {
  let delta = pixel - source.xy;
  let squared = dot(delta,delta) / (fieldUniforms.uViewport.w * fieldUniforms.uViewport.w);
  let normalized = clamp(dot(delta,delta) / (source.z * source.z),0.0,1.0);
  let window = 1.0 - normalized * normalized;
  let falloff = window * window / (1.0 + squared);
  let shadow = fieldUniforms.uViewport.z * clamp(textureSample(uMask, uSampler, clamp(pixel / fieldUniforms.uViewport.xy, vec2<f32>(0.0), vec2<f32>(1.0))).r, 0.0, 1.0);
  let energy = sourceColor.rgb * source.w * falloff * (1.0 - 0.8 * shadow);
  return vec4<f32>(energy, dot(energy,vec3<f32>(0.2126,0.7152,0.0722)) * sourceColor.a);
}
`;
const displayFragment = `
in vec2 vPosition;
in vec2 vCell;
in vec4 vColor;
out vec4 finalColor;
uniform vec4 uDisplay;
uniform vec4 uBoard;
uniform sampler2D uAtmosphere;
uniform sampler2D uLight;
uniform sampler2D uUnoccluded;
uniform sampler2D uGlobalMask;
void main() {
  vec2 uv = clamp(vPosition / uDisplay.xy, vec2(0.0), vec2(1.0));
  vec4 local = texture(uLight, uv);
  vec3 light = local.rgb;
  vec3 unoccluded = texture(uUnoccluded, uv).rgb;
  vec2 sampleUV = clamp(vCell / uBoard.xy,vec2(0.0),vec2(1.0)) * uBoard.z + uBoard.w;
  vec4 atmosphere = texture(uAtmosphere, vec2(sampleUV.x * 0.5,sampleUV.y));
  vec4 policy = texture(uAtmosphere, vec2(sampleUV.x * 0.5 + 0.5,sampleUV.y));
  float ambientSaturation = policy.r;
  float fill = smoothstep(0.0,max(policy.g,0.00001),max(light.r,max(light.g,light.b)));
  float shadow = texture(uGlobalMask,uv).r * (1.0-fill);
  vec3 ambient = atmosphere.rgb;
  float ambientEnergy = dot(ambient*(1.0-shadow),vec3(0.2126,0.7152,0.0722));
  float energy = ambientEnergy + dot(light,vec3(0.2126,0.7152,0.0722));
  float saturation = energy > 0.0 ? (ambientEnergy * ambientSaturation + local.a) / energy : ambientSaturation;
  float ambientPeak = max(ambient.r, max(ambient.g, ambient.b));
  ambient *= ambientPeak > atmosphere.a ? atmosphere.a / ambientPeak : 1.0;
  float budget = max(0.0, atmosphere.a - max(ambient.r, max(ambient.g, ambient.b)));
  float peak = max(unoccluded.r, max(unoccluded.g, unoccluded.b));
  float knee = budget * 0.7;
  float shoulder = budget - knee;
  float gain = 0.0;
  if (budget > 0.0) gain = peak <= knee ? 1.0 : (knee + shoulder * (peak - knee) / (shoulder + peak - knee)) / peak;
  // Occlusion removes radiance after exposure is chosen; it cannot boost another lamp.
  ambient *= 1.0-shadow;
  float checker = mix(1.0, 0.9, mod(floor(vCell.x) + floor(vCell.y), 2.0));
  vec3 lit = (ambient + light * gain) * checker;
  float gray = dot(lit,vec3(0.2126,0.7152,0.0722));
  vec3 graded = max(vec3(0.0),mix(vec3(gray),lit,saturation));
  float gradedPeak = max(graded.r,max(graded.g,graded.b));
  graded *= gradedPeak > atmosphere.a ? atmosphere.a / gradedPeak : 1.0;
  finalColor = vec4(pow(graded, vec3(1.0 / 2.2)), 1.0) * vColor;
}
`;
const displayWgsl = `${wgslVertex}
struct DisplayUniforms { uDisplay: vec4<f32>, uBoard: vec4<f32>, };
@group(2) @binding(0) var<uniform> displayUniforms: DisplayUniforms;
@group(2) @binding(1) var uLight: texture_2d<f32>;
@group(2) @binding(2) var uSampler: sampler;
@group(2) @binding(3) var uGlobalMask: texture_2d<f32>;
@group(2) @binding(4) var uAtmosphere: texture_2d<f32>;
@group(2) @binding(5) var uAtmosphereSampler: sampler;
@group(2) @binding(6) var uUnoccluded: texture_2d<f32>;
@fragment
fn mainFragment(@location(0) pixel: vec2<f32>, @location(1) color: vec4<f32>, @location(2) cell: vec2<f32>) -> @location(0) vec4<f32> {
  let uv = clamp(pixel / displayUniforms.uDisplay.xy, vec2<f32>(0.0), vec2<f32>(1.0));
  let local = textureSample(uLight, uSampler, uv);
  let light = local.rgb;
  let unoccluded = textureSample(uUnoccluded, uSampler, uv).rgb;
  let sampleUV = clamp(cell / displayUniforms.uBoard.xy,vec2<f32>(0.0),vec2<f32>(1.0)) * displayUniforms.uBoard.z + displayUniforms.uBoard.w;
  let atmosphere = textureSample(uAtmosphere, uAtmosphereSampler, vec2<f32>(sampleUV.x * 0.5,sampleUV.y));
  let policy = textureSample(uAtmosphere, uAtmosphereSampler, vec2<f32>(sampleUV.x * 0.5 + 0.5,sampleUV.y));
  let ambientSaturation = policy.r;
  let fill = smoothstep(0.0,max(policy.g,0.00001),max(light.r,max(light.g,light.b)));
  let shadow = textureSample(uGlobalMask,uSampler,uv).r * (1.0-fill);
  var ambient = atmosphere.rgb;
  let ambientEnergy = dot(ambient*(1.0-shadow),vec3<f32>(0.2126,0.7152,0.0722));
  let energy = ambientEnergy + dot(light,vec3<f32>(0.2126,0.7152,0.0722));
  var saturation = ambientSaturation;
  if (energy > 0.0) { saturation = (ambientEnergy * ambientSaturation + local.a) / energy; }
  let ambientPeak = max(ambient.r, max(ambient.g, ambient.b));
  if (ambientPeak > atmosphere.a) { ambient *= atmosphere.a / ambientPeak; }
  let budget = max(0.0, atmosphere.a - max(ambient.r, max(ambient.g, ambient.b)));
  let peak = max(unoccluded.r, max(unoccluded.g, unoccluded.b));
  let knee = budget * 0.7;
  let shoulder = budget - knee;
  var gain = 0.0;
  if (budget > 0.0) {
    gain = 1.0;
    if (peak > knee) { gain = (knee + shoulder * (peak - knee) / (shoulder + peak - knee)) / peak; }
  }
  ambient *= 1.0-shadow;
  let checker = mix(1.0, 0.9, (floor(cell.x) + floor(cell.y)) % 2.0);
  let lit = (ambient + light * gain) * checker;
  let gray = dot(lit,vec3<f32>(0.2126,0.7152,0.0722));
  var graded = max(vec3<f32>(0.0),mix(vec3<f32>(gray),lit,saturation));
  let gradedPeak = max(graded.r,max(graded.g,graded.b));
  if (gradedPeak > atmosphere.a) { graded *= atmosphere.a / gradedPeak; }
  return vec4<f32>(pow(graded, vec3<f32>(1.0 / 2.2)), 1.0) * color;
}
`;

/** Shadow direction/coverage is independent of the renderer's Sprite pool and draw lifetime. */
const readCasterPosesFn = (
	caster: createLightFieldFx.Caster,
	source: PointLight | undefined,
	bodies: readonly BodyShadowSchema.Type[],
) => {
	if (source !== undefined)
		return [
			readShadowPoseFn({
				x: caster.x,
				y: caster.y,
				offset: caster.offset,
				source,
			}),
		];
	return bodies.map((body) => ({
		x: caster.x + Math.cos((body.angle * Math.PI) / 180) * 0.2 + (caster.offset?.x ?? 0) / 100,
		y: caster.y + Math.sin((body.angle * Math.PI) / 180) * 0.2 + (caster.offset?.y ?? 0) / 100,
		alpha: body.strength,
	}));
};

const readGeometryKeyFn = (frame: createLightFieldFx.Frame): readonly unknown[] => [
	frame.width,
	frame.height,
	frame.resolution,
	frame.cellSize,
	frame.board.x,
	frame.board.y,
	frame.board.width,
	frame.board.height,
	frame.camera.a,
	frame.camera.b,
	frame.camera.c,
	frame.camera.d,
	frame.camera.tx,
	frame.camera.ty,
	frame.lighting.ground,
	...frame.lighting.policyKey,
	frame.sources.length,
	frame.casters.length,
	...frame.sources.flatMap((source) => [
		source.id,
		source.ownerId,
		source.x,
		source.y,
		source.radius,
		source.color,
		source.intensity,
		source.saturation,
	]),
	...frame.casters.flatMap((caster) => [
		caster.key,
		caster.ownerId,
		caster.x,
		caster.y,
		caster.size,
		caster.imageX,
		caster.imageY,
		caster.alpha,
		caster.primary,
		caster.offset?.x ?? 0,
		caster.offset?.y ?? 0,
	]),
];

/** Half-float encoding for bounded nonnegative authored lighting values. */
const halfFn = (value: number) => {
	if (value < 2 ** -14) return Math.round(value * 2 ** 24);
	const exponent = Math.floor(Math.log2(value));
	return ((exponent + 15) << 10) + Math.round((value / 2 ** exponent - 1) * 1024);
};

const readSourceScreenPoseFn = (source: PointLight, frame: createLightFieldFx.Frame) => {
	if (source.intensity <= 0) return null;
	const x = source.x * frame.cellSize,
		y = source.y * frame.cellSize;
	const screenX = frame.camera.a * x + frame.camera.c * y + frame.camera.tx;
	const screenY = frame.camera.b * x + frame.camera.d * y + frame.camera.ty;
	const radius = source.radius * frame.cellSize * Math.hypot(frame.camera.a, frame.camera.b);
	const nearestX = Math.max(0, Math.min(frame.width, screenX));
	const nearestY = Math.max(0, Math.min(frame.height, screenY));
	if (Math.hypot(screenX - nearestX, screenY - nearestY) >= radius) return null;
	return {
		screenX,
		screenY,
		radius,
	};
};

const closeShadowCopiesFx = (copies: readonly Sprite[]) =>
	copies.reduce(
		(cleanup, copy) =>
			cleanup.pipe(
				Effect.ensuring(
					Effect.sync(() => {
						copy.filters = null;
					}).pipe(Effect.ensuring(Effect.sync(() => copy.destroy()))),
				),
			),
		Effect.void,
	);

/** Owns only the visible Board light field. Canonical queries never read its textures or caches. */
export const createLightFieldFx = Effect.fn("createLightFieldFx")(function* ({
	application,
	container: parent,
}: {
	readonly application: PixiApplicationOwner;
	readonly container: Container;
}) {
	const scope = yield* Scope.make();
	let closed = false;
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
		}).pipe(
			Effect.ensuring(Scope.close(scope, Exit.void)),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	const closeFx = closeExitFx.pipe(
		Effect.flatMap((exit) => exit),
		Effect.uninterruptible,
	);
	return yield* Effect.gen(function* () {
		const renderer = application.app.renderer;
		const targets = yield* Effect.forEach(
			Array.from(
				{
					length: 3,
				},
				(_, index) => index,
			),
			(index) =>
				Effect.acquireRelease(
					Effect.sync(() =>
						RenderTexture.create({
							width: 1,
							height: 1,
							resolution: 1,
							format: index === 0 ? "rgba8unorm" : "rgba16float",
							antialias: false,
							scaleMode: "linear",
							autoGenerateMipmaps: false,
							mipLevelCount: 1,
						}),
					),
					(texture) => Effect.sync(() => texture.destroy(true)),
				),
		);
		const mask = targets[0]!;
		const handoff = yield* Effect.acquireRelease(
			createAtmosphereShadowHandoffFx(application),
			(owner) => owner.closeFx,
		);
		const light = targets[1]!;
		const unoccluded = targets[2]!;
		const atmosphereTexture = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new BufferImageSource({
						resource: new Uint16Array(4),
						width: 1,
						height: 1,
						format: "rgba16float",
						alphaMode: "no-premultiply-alpha",
						scaleMode: "linear",
						autoGenerateMipmaps: false,
					}),
			),
			(source) => Effect.sync(() => source.destroy()),
		);
		const unitGeometry = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new MeshGeometry({
						positions: new Float32Array([
							0,
							0,
							1,
							0,
							1,
							1,
							0,
							1,
						]),
						uvs: new Float32Array([
							0,
							0,
							1,
							0,
							1,
							1,
							0,
							1,
						]),
						indices: new Uint32Array([
							0,
							1,
							2,
							0,
							2,
							3,
						]),
					}),
			),
			(geometry) => Effect.sync(() => geometry.destroy(true)),
		);
		unitGeometry.addAttribute("aSource", {
			buffer: new Buffer({
				data: new Float32Array(16),
				usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
				shrinkToFit: false,
			}),
			format: "float32x4",
		});
		unitGeometry.addAttribute("aSourceColor", {
			buffer: new Buffer({
				data: new Float32Array(16),
				usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
				shrinkToFit: false,
			}),
			format: "float32x4",
		});
		const groundGeometry = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new MeshGeometry({
						positions: new Float32Array(8),
						uvs: new Float32Array(8),
						indices: new Uint32Array([
							0,
							1,
							2,
							0,
							2,
							3,
						]),
					}),
			),
			(geometry) => Effect.sync(() => geometry.destroy(true)),
		);
		const fieldUniforms = new UniformGroup({
			uViewport: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
		});
		const displayUniforms = new UniformGroup({
			uDisplay: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uBoard: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
		});
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => fieldUniforms.buffer?.destroy()).pipe(
				Effect.ensuring(Effect.sync(() => displayUniforms.buffer?.destroy())),
			),
		);
		const fieldShader = yield* Effect.acquireRelease(
			Effect.sync(() =>
				Shader.from({
					gl: {
						vertex: fieldVertex,
						fragment: accumulationFragment,
					},
					gpu: {
						vertex: {
							source: accumulationWgsl,
							entryPoint: "mainVertex",
						},
						fragment: {
							source: accumulationWgsl,
							entryPoint: "mainFragment",
						},
					},
					resources: {
						fieldUniforms,
						uMask: mask.source,
						uSampler: mask.source.style,
					},
				}),
			),
			(shader) => Effect.sync(() => shader.destroy()),
		);
		const displayShader = yield* Effect.acquireRelease(
			Effect.sync(() =>
				Shader.from({
					gl: {
						vertex,
						fragment: displayFragment,
					},
					gpu: {
						vertex: {
							source: displayWgsl,
							entryPoint: "mainVertex",
						},
						fragment: {
							source: displayWgsl,
							entryPoint: "mainFragment",
						},
					},
					resources: {
						displayUniforms,
						uLight: light.source,
						uUnoccluded: unoccluded.source,
						uGlobalMask: mask.source,
						uSampler: light.source.style,
						uAtmosphere: atmosphereTexture,
						uAtmosphereSampler: atmosphereTexture.style,
					},
				}),
			),
			(shader) => Effect.sync(() => shader.destroy()),
		);
		const container = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Container({
						eventMode: "none",
						label: "BoardLightField",
					}),
			),
			(container) =>
				Effect.sync(() =>
					container.destroy({
						children: true,
					}),
				),
		);
		const maskScene = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Container({
						eventMode: "none",
					}),
			),
			(container) =>
				Effect.sync(() =>
					container.destroy({
						children: true,
					}),
				),
		);

		const empty = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Container({
						eventMode: "none",
					}),
			),
			(container) => Effect.sync(() => container.destroy()),
		);
		const sourceScene = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Container({
						eventMode: "none",
						label: "PointLightPass",
					}),
			),
			(container) =>
				Effect.sync(() =>
					container.destroy({
						children: true,
					}),
				),
		);
		const fieldState = new State();
		fieldState.blend = true;
		const fieldMesh = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new Mesh({
						geometry: unitGeometry,
						shader: fieldShader,
						state: fieldState,
						eventMode: "none",
					}),
			),
			(mesh) => Effect.sync(() => mesh.destroy()),
		);
		fieldMesh.blendMode = "add";
		// Pixi projects a child's blend mode during group updates. A Mesh used as
		// the render root keeps the group's normal mode and overwrites earlier lights.
		sourceScene.addChild(fieldMesh);
		const ground = new Mesh({
			geometry: groundGeometry,
			shader: displayShader,
			eventMode: "none",
		});
		container.addChild(ground);
		parent.addChild(container);
		const masks: Sprite[] = [];
		yield* Effect.addFinalizer(() =>
			Effect.suspend(() => closeShadowCopiesFx(masks.splice(0))),
		);

		let previous: readonly unknown[] = [];
		let previousBodies: readonly number[] = [];
		let previousGround: Float32Array | undefined;
		const casterLighting = new Map<createLightFieldFx.Caster, ReceiverLighting>();
		let previousFillSources: readonly unknown[] = [];
		let receiverLighting = new Map<string, ReceiverLighting>();
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				previousFillSources = [];
				receiverLighting.clear();
			}),
		);
		const camera = new Matrix();
		const shadowTransform = new Matrix();
		const renderMasksFx = Effect.fnUntraced(function* (
			frame: createLightFieldFx.Frame,
			source: PointLight | undefined,
		) {
			maskScene.removeChildren();
			let used = 0;
			yield* Effect.gen(function* () {
				for (const caster of frame.casters) {
					if (caster.alpha <= 0 || caster.primary.destroyed) continue;
					if (source?.ownerId === caster.ownerId) continue;
					const sampled = casterLighting.get(caster)!;
					const fill =
						source === undefined ? 0 : (sampled.fills.get(source.ownerId) ?? 0);
					if (fill >= 1) continue;
					if (
						source !== undefined &&
						Math.hypot(caster.imageX - source.x, caster.imageY - source.y) >
							source.radius + caster.size / frame.cellSize + 0.3
					)
						continue;
					const poses = readCasterPosesFn(caster, source, sampled.bodies);
					for (const pose of poses) {
						if (pose.alpha <= 0) continue;
						let copy = masks[used];
						if (copy === undefined) {
							copy = new Sprite({
								texture: Texture.EMPTY,
								anchor: 0.5,
								eventMode: "none",
								blendMode: "max",
							});
							masks.push(copy);
						}
						used += 1;
						copy.texture = caster.primary;
						const size = caster.size * 1.15;
						const scaleX = size / caster.primary.orig.width;
						const scaleY = size / caster.primary.orig.height;
						const worldX = (caster.imageX + pose.x - caster.x) * frame.cellSize;
						const worldY = (caster.imageY + pose.y - caster.y) * frame.cellSize;
						// Merge cached soft silhouettes in screen space without per-source blur targets.
						shadowTransform.set(
							camera.a * scaleX,
							camera.b * scaleX,
							camera.c * scaleY,
							camera.d * scaleY,
							camera.a * worldX + camera.c * worldY + camera.tx,
							camera.b * worldX + camera.d * worldY + camera.ty,
						);
						copy.setFromMatrix(shadowTransform);
						copy.alpha = caster.alpha * pose.alpha * (1 - fill);
						maskScene.addChild(copy);
					}
				}
				if (used > 0 || source === undefined)
					renderer.render({
						container: used === 0 ? empty : maskScene,
						target: mask,
						clear: true,
						clearColor: [
							0,
							0,
							0,
							0,
						],
					});
			}).pipe(
				Effect.ensuring(
					Effect.sync(() => {
						// Borrowed face textures never outlive this synchronous mask draw or its failure.
						for (const copy of masks) copy.texture = Texture.EMPTY;
					}),
				),
			);
			return used;
		});

		const updateFx = Effect.fnUntraced(function* (frame: createLightFieldFx.Frame) {
			if (closed) return;
			displayUniforms.uniforms.uDisplay.set([
				frame.width,
				frame.height,
				0,
				0,
			]);
			displayUniforms.uniforms.uBoard.set([
				frame.board.width / frame.cellSize,
				frame.board.height / frame.cellSize,
				(frame.lighting.size - 1) / frame.lighting.size,
				0.5 / frame.lighting.size,
			]);
			if (previousGround !== frame.lighting.ground) {
				previousGround = frame.lighting.ground;
				atmosphereTexture.resource = Uint16Array.from(frame.lighting.ground, halfFn);
				atmosphereTexture.resize(frame.lighting.size * 2, frame.lighting.size);
				atmosphereTexture.update();
			}
			const next = readGeometryKeyFn(frame);
			const localChanged =
				next.length !== previous.length ||
				next.some((value, index) => value !== previous[index]);
			const bodiesChanged =
				previousBodies.length !== frame.lighting.bodyKey.length ||
				frame.lighting.bodyKey.some((value, index) => value !== previousBodies[index]);
			if (!localChanged && !bodiesChanged) return;
			previous = next;
			previousBodies = frame.lighting.bodyKey;
			// Ambient-only scenes need no viewport-sized light storage.
			const storageSize =
				frame.sources.length === 0 && frame.casters.length === 0
					? {
							width: 1,
							height: 1,
							resolution: 1,
						}
					: frame;
			for (const target of [
				mask,
				light,
			])
				target.resize(
					storageSize.width,
					storageSize.height,
					Math.min(1, storageSize.resolution),
				);
			const { x, y, width, height } = frame.board;
			groundGeometry.positions = new Float32Array([
				x,
				y,
				x + width,
				y,
				x + width,
				y + height,
				x,
				y + height,
			]);
			// Material coordinates stay attached to Board cells through camera motion.
			groundGeometry.uvs = new Float32Array([
				0,
				0,
				width / frame.cellSize,
				0,
				width / frame.cellSize,
				height / frame.cellSize,
				0,
				height / frame.cellSize,
			]);
			camera.set(
				frame.camera.a,
				frame.camera.b,
				frame.camera.c,
				frame.camera.d,
				frame.camera.tx,
				frame.camera.ty,
			);
			if (localChanged)
				renderer.render({
					container: empty,
					target: light,
					clear: true,
					clearColor: [
						0,
						0,
						0,
						0,
					],
				});
			fieldUniforms.uniforms.uViewport.set([
				frame.width,
				frame.height,
				0,
				0,
			]);

			const fillSources = frame.sources.flatMap((source) => [
				source.ownerId,
				source.x,
				source.y,
				source.radius,
				source.color,
				source.intensity,
			]);
			const sameSources =
				fillSources.length === previousFillSources.length &&
				fillSources.every((value, index) => value === previousFillSources[index]);
			casterLighting.clear();
			const ownerSamples = new Map<string, ReceiverLighting>();
			for (const caster of frame.casters) {
				let sampled = ownerSamples.get(caster.ownerId);
				if (sampled === undefined) {
					const illumination = frame.lighting.sampleFn(
						(caster.x * frame.cellSize - frame.board.x) / frame.board.width,
						(caster.y * frame.cellSize - frame.board.y) / frame.board.height,
					);
					const previousSample = receiverLighting.get(caster.ownerId);
					const fills =
						sameSources &&
						previousSample !== undefined &&
						previousSample.x === caster.x &&
						previousSample.y === caster.y &&
						previousSample.ambientColor === illumination.board.color &&
						previousSample.ambientIntensity === illumination.board.intensity &&
						previousSample.capacity === illumination.shadowCapacity
							? previousSample.fills
							: readShadowFillFn({
									x: caster.x,
									y: caster.y,
									ambient: illumination.board,
									sources: frame.sources,
									capacity: illumination.shadowCapacity,
								});
					sampled = {
						x: caster.x,
						y: caster.y,
						ambientColor: illumination.board.color,
						ambientIntensity: illumination.board.intensity,
						capacity: illumination.shadowCapacity,
						fills,
						bodies: illumination.bodies,
					};
					ownerSamples.set(caster.ownerId, sampled);
				}
				casterLighting.set(caster, sampled);
			}
			// Only scalar inputs/results survive a redraw; retired faces and their textures do not.
			previousFillSources = fillSources;
			receiverLighting = ownerSamples;
			const drawSourcesFn = (
				sources: readonly PointLight[],
				shadowed: boolean,
				target = light,
			) => {
				if (sources.length === 0) return;
				const positions = new Float32Array(sources.length * 8),
					sourceData = new Float32Array(sources.length * 16),
					colors = new Float32Array(sources.length * 16),
					indices = new Uint32Array(sources.length * 6);
				sources.forEach((source, index) => {
					const pose = readSourceScreenPoseFn(source, frame)!;
					const color = readLightRadianceFn({
						color: source.color,
						intensity: 1,
					});
					const x0 = Math.max(0, pose.screenX - pose.radius),
						y0 = Math.max(0, pose.screenY - pose.radius);
					const x1 = Math.min(frame.width, pose.screenX + pose.radius),
						y1 = Math.min(frame.height, pose.screenY + pose.radius);
					positions.set(
						[
							x0,
							y0,
							x1,
							y0,
							x1,
							y1,
							x0,
							y1,
						],
						index * 8,
					);
					for (let corner = 0; corner < 4; corner++) {
						sourceData.set(
							[
								pose.screenX,
								pose.screenY,
								pose.radius,
								source.intensity,
							],
							index * 16 + corner * 4,
						);
						colors.set(
							[
								color.red,
								color.green,
								color.blue,
								source.saturation,
							],
							index * 16 + corner * 4,
						);
					}
					const vertex = index * 4;
					indices.set(
						[
							vertex,
							vertex + 1,
							vertex + 2,
							vertex,
							vertex + 2,
							vertex + 3,
						],
						index * 6,
					);
				});
				unitGeometry.positions = positions;
				unitGeometry.uvs = new Float32Array(positions.length);
				unitGeometry.indices = indices;
				unitGeometry.getBuffer("aSource").data = sourceData;
				unitGeometry.getBuffer("aSourceColor").data = colors;
				fieldUniforms.uniforms.uViewport.set([
					frame.width,
					frame.height,
					shadowed ? 1 : 0,
					frame.cellSize * Math.hypot(camera.a, camera.b),
				]);
				renderer.render({
					container: sourceScene,
					target,
					clear: false,
				});
			};
			let peakUsed = 0;
			yield* Effect.gen(function* () {
				const unshadowed: PointLight[] = [];
				const visibleSources: PointLight[] = [];
				let localMasksUsed = false;
				for (const source of localChanged ? frame.sources : []) {
					if (readSourceScreenPoseFn(source, frame) === null) continue;
					visibleSources.push(source);
					const used = yield* renderMasksFx(frame, source);
					peakUsed = Math.max(peakUsed, used);
					if (used === 0) unshadowed.push(source);
					else {
						localMasksUsed = true;
						drawSourcesFn(
							[
								source,
							],
							true,
						);
					}
				}
				drawSourcesFn(unshadowed, false);
				if (localChanged) {
					displayShader.resources.uUnoccluded = localMasksUsed
						? unoccluded.source
						: light.source;
					if (localMasksUsed) {
						unoccluded.resize(frame.width, frame.height, Math.min(1, frame.resolution));
						renderer.render({
							container: empty,
							target: unoccluded,
							clear: true,
							clearColor: [
								0,
								0,
								0,
								0,
							],
						});
						// One batched reference pass shares the local-field cache. Per-source masks
						// never change another lamp's exposure. Fully filled scenes reuse light itself.
						drawSourcesFn(visibleSources, false, unoccluded);
					} else unoccluded.resize(1, 1, 1);
				}
				peakUsed = Math.max(peakUsed, yield* renderMasksFx(frame, undefined));
				displayShader.resources.uGlobalMask = (yield* handoff.renderFx(mask, {
					width: frame.width,
					height: frame.height,
					resolution: frame.resolution,
					camera: frame.camera,
					progress: frame.lighting.shadowProgress,
				})).source;
			}).pipe(
				Effect.ensuring(Effect.suspend(() => closeShadowCopiesFx(masks.splice(peakUsed)))),
			);
		});
		return {
			container,
			captureFx: handoff.captureFx,
			atmosphereSource: atmosphereTexture,
			updateFx,
			closeFx,
		} satisfies createLightFieldFx.Owner;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
