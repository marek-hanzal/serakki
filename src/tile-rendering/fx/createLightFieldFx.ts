import { Effect, Exit, Scope } from "effect";
import {
	BlurFilter,
	Container,
	Matrix,
	Mesh,
	MeshGeometry,
	Rectangle,
	RenderTexture,
	Shader,
	Sprite,
	State,
	Texture,
	UniformGroup,
} from "pixi.js";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { Light } from "~/lighting/type/Light";
import type { PointLight } from "~/lighting/type/PointLight";
import type { ShadowOffsetSchema } from "~/lighting/schema/ShadowOffsetSchema";
import type { BodyShadowSchema } from "~/lighting/schema/BodyShadowSchema";
import { readShadowFillFn } from "~/lighting/fn/readShadowFillFn";
import { readShadowPoseFn } from "~/lighting/fn/readShadowPoseFn";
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
		readonly ambient: Light;
		readonly maxBrightness: number;
		readonly shadowCapacity: number;
		readonly bodies: readonly BodyShadowSchema.Type[];
	}
	export interface Owner {
		readonly container: Container;
		readonly updateFx: (frame: Frame) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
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
const accumulationFragment = `
in vec2 vPosition;
out vec4 finalColor;
uniform vec4 uSource;
uniform vec4 uSourceColor;
uniform vec4 uViewport;
uniform sampler2D uMask;
void main() {
  float fraction = clamp(1.0 - length(vPosition - uSource.xy) / uSource.z, 0.0, 1.0);
  float falloff = fraction * fraction * (3.0 - 2.0 * fraction);
  float shadow = clamp(texture(uMask, clamp(vPosition / uViewport.xy, vec2(0.0), vec2(1.0))).r, 0.0, 1.0);
  finalColor = vec4(uSourceColor.rgb * uSource.w * falloff * (1.0 - 0.8 * shadow), 1.0);
}
`;
const accumulationWgsl = `${wgslVertex}
struct FieldUniforms { uSource: vec4<f32>, uSourceColor: vec4<f32>, uViewport: vec4<f32>, };
@group(2) @binding(0) var<uniform> fieldUniforms: FieldUniforms;
@group(2) @binding(1) var uMask: texture_2d<f32>;
@group(2) @binding(2) var uSampler: sampler;
@fragment
fn mainFragment(@location(0) pixel: vec2<f32>, @location(1) color: vec4<f32>) -> @location(0) vec4<f32> {
  let fraction = clamp(1.0 - length(pixel - fieldUniforms.uSource.xy) / fieldUniforms.uSource.z, 0.0, 1.0);
  let falloff = fraction * fraction * (3.0 - 2.0 * fraction);
  let shadow = clamp(textureSample(uMask, uSampler, clamp(pixel / fieldUniforms.uViewport.xy, vec2<f32>(0.0), vec2<f32>(1.0))).r, 0.0, 1.0);
  return vec4<f32>(fieldUniforms.uSourceColor.rgb * fieldUniforms.uSource.w * falloff * (1.0 - 0.8 * shadow), 1.0);
}
`;
const displayFragment = `
in vec2 vPosition;
in vec2 vCell;
in vec4 vColor;
out vec4 finalColor;
uniform vec4 uDisplay;
uniform vec4 uAmbient;
uniform sampler2D uLight;
uniform sampler2D uGlobalMask;
void main() {
  vec2 uv = clamp(vPosition / uDisplay.xy, vec2(0.0), vec2(1.0));
  vec3 light = texture(uLight, uv).rgb;
  vec3 ambient = uAmbient.rgb;
  float ambientPeak = max(ambient.r, max(ambient.g, ambient.b));
  ambient *= ambientPeak > uDisplay.z ? uDisplay.z / ambientPeak : 1.0;
  float budget = max(0.0, uDisplay.z - max(ambient.r, max(ambient.g, ambient.b)));
  float peak = max(light.r, max(light.g, light.b));
  float knee = budget * 0.7;
  float shoulder = budget - knee;
  float gain = 0.0;
  if (budget > 0.0) gain = peak <= knee ? 1.0 : (knee + shoulder * (peak - knee) / (shoulder + peak - knee)) / peak;
  float checker = mix(1.0, 0.9, mod(floor(vCell.x) + floor(vCell.y), 2.0));
  finalColor = vec4(pow((ambient + light * gain) * checker * (1.0 - texture(uGlobalMask,uv).r), vec3(1.0 / 2.2)), 1.0) * vColor;
}
`;
const displayWgsl = `${wgslVertex}
struct DisplayUniforms { uDisplay: vec4<f32>, uAmbient: vec4<f32>, };
@group(2) @binding(0) var<uniform> displayUniforms: DisplayUniforms;
@group(2) @binding(1) var uLight: texture_2d<f32>;
@group(2) @binding(2) var uSampler: sampler;
@group(2) @binding(3) var uGlobalMask: texture_2d<f32>;
@fragment
fn mainFragment(@location(0) pixel: vec2<f32>, @location(1) color: vec4<f32>, @location(2) cell: vec2<f32>) -> @location(0) vec4<f32> {
  let uv = clamp(pixel / displayUniforms.uDisplay.xy, vec2<f32>(0.0), vec2<f32>(1.0));
  let light = textureSample(uLight, uSampler, uv).rgb;
  var ambient = displayUniforms.uAmbient.rgb;
  let ambientPeak = max(ambient.r, max(ambient.g, ambient.b));
  if (ambientPeak > displayUniforms.uDisplay.z) { ambient *= displayUniforms.uDisplay.z / ambientPeak; }
  let budget = max(0.0, displayUniforms.uDisplay.z - max(ambient.r, max(ambient.g, ambient.b)));
  let peak = max(light.r, max(light.g, light.b));
  let knee = budget * 0.7;
  let shoulder = budget - knee;
  var gain = 0.0;
  if (budget > 0.0) {
    gain = 1.0;
    if (peak > knee) { gain = (knee + shoulder * (peak - knee) / (shoulder + peak - knee)) / peak; }
  }
  let checker = mix(1.0, 0.9, (floor(cell.x) + floor(cell.y)) % 2.0);
  return vec4<f32>(pow((ambient + light * gain) * checker * (1.0 - textureSample(uGlobalMask,uSampler,uv).r), vec3<f32>(1.0 / 2.2)), 1.0) * color;
}
`;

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
	frame.shadowCapacity,
	frame.ambient.color,
	frame.ambient.intensity,
	frame.bodies.length,
	...frame.bodies.flatMap((body) => [
		body.angle,
		body.strength,
	]),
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

/** A local source yields one translated silhouette; phase bodies yield global directions alongside local shadows. */
const readCasterShadowPosesFn = (
	frame: createLightFieldFx.Frame,
	caster: createLightFieldFx.Caster,
	source: PointLight | undefined,
) => {
	if (source !== undefined) {
		const fill = readShadowFillFn({
			x: caster.x,
			y: caster.y,
			ambient: frame.ambient,
			sources: frame.sources,
			capacity: frame.shadowCapacity,
			sourceOwnerId: source.ownerId,
		});
		const pose = readShadowPoseFn({
			x: caster.x,
			y: caster.y,
			offset: caster.offset,
			source,
		});
		return [
			{
				...pose,
				alpha: pose.alpha * (1 - fill),
			},
		];
	}
	return frame.bodies.map((body) => ({
		x: caster.x + Math.cos((body.angle * Math.PI) / 180) * 0.2 + (caster.offset?.x ?? 0) / 100,
		y: caster.y + Math.sin((body.angle * Math.PI) / 180) * 0.2 + (caster.offset?.y ?? 0) / 100,
		alpha: body.strength,
	}));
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

/** Native blur passes own their uniforms; WebGPU may replace their public bindings while drawing. */
const createShadowBlurFx = Effect.fnUntraced(function* () {
	const filter = new BlurFilter({
		strength: 1,
		quality: 2,
		kernelSize: 9,
		resolution: "inherit",
	});
	const uniforms = [
		filter.blurXFilter.resources.blurUniforms,
		filter.blurYFilter.resources.blurUniforms,
	].filter((value) => value instanceof UniformGroup);
	return {
		filter,
		closeFx: uniforms.reduce(
			(cleanup, group) =>
				cleanup.pipe(Effect.ensuring(Effect.sync(() => group.buffer?.destroy()))),
			Effect.sync(() => filter.blurXFilter.destroy()).pipe(
				Effect.ensuring(Effect.sync(() => filter.blurYFilter.destroy())),
				Effect.ensuring(Effect.sync(() => filter.destroy())),
			),
		),
	};
});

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
					length: 2,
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
							scaleMode: "nearest",
							autoGenerateMipmaps: false,
							mipLevelCount: 1,
						}),
					),
					(texture) => Effect.sync(() => texture.destroy(true)),
				),
		);
		const mask = targets[0]!;
		const light = targets[1]!;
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
			uSource: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uSourceColor: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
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
			uAmbient: {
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
						vertex,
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
						uGlobalMask: mask.source,
						uSampler: light.source.style,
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
		const shadowBlur = yield* Effect.acquireRelease(
			createShadowBlurFx(),
			(blur) => blur.closeFx,
		);

		const filterArea = new Rectangle();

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
		maskScene.filters = [
			shadowBlur.filter,
		];
		maskScene.filterArea = filterArea;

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
		const camera = new Matrix();
		const shadowTransform = new Matrix();
		const renderMasksFx = Effect.fnUntraced(function* (
			frame: createLightFieldFx.Frame,
			source: PointLight | undefined,
		) {
			maskScene.removeChildren();
			filterArea.width = frame.width;
			filterArea.height = frame.height;
			const pixelCell = frame.cellSize * Math.hypot(camera.a, camera.b);
			shadowBlur.filter.strength = pixelCell * 0.015;
			let used = 0;
			yield* Effect.gen(function* () {
				for (const caster of frame.casters) {
					if (caster.alpha <= 0 || caster.primary.destroyed) continue;
					if (source?.ownerId === caster.ownerId) continue;
					for (const pose of readCasterShadowPosesFn(frame, caster, source)) {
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
						// Merge upright silhouettes in screen space; the source shares one blur pass.
						shadowTransform.set(
							camera.a * scaleX,
							camera.b * scaleX,
							camera.c * scaleY,
							camera.d * scaleY,
							camera.a * worldX + camera.c * worldY + camera.tx,
							camera.b * worldX + camera.d * worldY + camera.ty,
						);
						copy.setFromMatrix(shadowTransform);
						copy.alpha = caster.alpha * pose.alpha;
						maskScene.addChild(copy);
					}
				}
				renderer.render({
					container: maskScene.children.length === 0 ? empty : maskScene,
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
				frame.maxBrightness ** 2.2,
				1,
			]);
			displayUniforms.uniforms.uAmbient.set([
				(((frame.ambient.color >> 16) & 255) / 255) * frame.ambient.intensity,
				(((frame.ambient.color >> 8) & 255) / 255) * frame.ambient.intensity,
				((frame.ambient.color & 255) / 255) * frame.ambient.intensity,
				1,
			]);
			const next = readGeometryKeyFn(frame);
			if (
				next.length === previous.length &&
				next.every((value, index) => value === previous[index])
			)
				return;
			previous = next;
			// Ambient-only scenes need no viewport-sized light storage.
			const storageSize =
				frame.sources.length === 0 && frame.bodies.length === 0
					? {
							width: 1,
							height: 1,
							resolution: 1,
						}
					: frame;
			for (const target of targets)
				target.resize(storageSize.width, storageSize.height, storageSize.resolution);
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

			let peakUsed = 0;
			yield* Effect.gen(function* () {
				for (const source of frame.sources) {
					const pose = readSourceScreenPoseFn(source, frame);
					if (pose === null) continue;
					const { screenX, screenY, radius } = pose;
					peakUsed = Math.max(peakUsed, yield* renderMasksFx(frame, source));
					fieldMesh.position.set(screenX - radius, screenY - radius);
					fieldMesh.scale.set(radius * 2, radius * 2);
					fieldUniforms.uniforms.uSource.set([
						screenX,
						screenY,
						radius,
						source.intensity,
					]);
					fieldUniforms.uniforms.uSourceColor.set([
						((source.color >> 16) & 255) / 255,
						((source.color >> 8) & 255) / 255,
						(source.color & 255) / 255,
						1,
					]);
					renderer.render({
						container: sourceScene,
						target: light,
						clear: false,
					});
				}
				peakUsed = Math.max(peakUsed, yield* renderMasksFx(frame, undefined));
			}).pipe(
				Effect.ensuring(Effect.suspend(() => closeShadowCopiesFx(masks.splice(peakUsed)))),
			);
		});
		return {
			container,
			updateFx,
			closeFx,
		} satisfies createLightFieldFx.Owner;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
