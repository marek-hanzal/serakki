// long-file: 1019 lines; one lighting-frame owner: shadow-footprint culling, the ground WGSL, mask atlas, history targets and version-keyed invalidation share one caster geometry and GPU resource set behind updateFx.
import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import { LightFalloffCode } from "~/tile-rendering/constant/LightFalloffCode";
import { lightSourceIndexShader } from "~/tile-rendering/constant/lightSourceIndexShader";
import { boardStencil } from "~/tile-rendering/constant/boardStencil";
import { Effect } from "effect";
import { match } from "ts-pattern";
import {
	AlwaysStencilFunc,
	ReplaceStencilOp,
	CustomBlending,
	DataTexture,
	DataUtils,
	FloatType,
	HalfFloatType,
	LinearFilter,
	MaxEquation,
	Mesh,
	MeshBasicNodeMaterial,
	NearestFilter,
	OneFactor,
	OrthographicCamera,
	PlaneGeometry,
	QuadMesh,
	RenderTarget,
	RGBAFormat,
	Scene,
	Vector4,
	type Texture,
	type BufferGeometry,
} from "three/webgpu";
import {
	Fn,
	If,
	float,
	vec2,
	mix,
	positionWorld,
	sampler,
	smoothstep,
	texture,
	uniform,
	uniformTexture,
	uv,
	vec3,
	wgsl,
	wgslFn,
} from "three/tsl";
import type { LightSourceIndex } from "~/tile-rendering/type/LightSourceIndex";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { PointLight } from "~/lighting/type/PointLight";
import type { ShadowOffsetSchema } from "~/lighting/schema/ShadowOffsetSchema";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { readShadowFillFn } from "~/lighting/fn/readShadowFillFn";
import { readShadowPoseFn } from "~/lighting/fn/readShadowPoseFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace createLightFieldFx {
	export interface Caster {
		readonly key: object;
		readonly ownerId: string;
		readonly x: number;
		readonly y: number;
		readonly size: number;
		readonly imageAnchorX: number;
		readonly imageAnchorY: number;
		readonly imageTop: number;
		readonly alpha: number;
		readonly primary: ArtworkShadowMask;
		readonly offset?: ShadowOffsetSchema.Type;
	}
	export interface Frame {
		readonly cellSize: number;
		readonly board: {
			readonly x: number;
			readonly y: number;
			readonly width: number;
			readonly height: number;
		};
		readonly sources: readonly PointLight[];
		readonly casters: readonly Caster[];
		readonly lighting: {
			readonly shadowProgress?: number;
			readonly ground: Float32Array;
			readonly bodyKey: readonly number[];
			readonly policyKey: readonly unknown[];
			readonly size: number;
			readonly sampleFn: (x: number, y: number) => AtmosphereLighting;
		};
	}
	export interface Owner {
		readonly atmosphere: Texture;
		readonly sourceTexture: Texture;
		readonly readSourceVersionFn: () => number;
		readonly captureFx: Effect.Effect<void>;
		readonly updateFx: (frame: Frame) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const equalValuesFn = (left: readonly unknown[], right: readonly unknown[]) =>
	left.length === right.length && left.every((value, index) => value === right[index]);

type CoverageKey = readonly [
	sourceGeometryVersion: number,
	ownerId: string | undefined,
	casterVersion: number,
	fillVersion: number,
	...policy: unknown[],
];

interface ShadowGeometry {
	readonly width: number;
	readonly height: number;
	readonly paddingX: number;
	readonly paddingY: number;
	readonly across: number;
	readonly depth: number;
}

const readShadowGeometryFn = (caster: createLightFieldFx.Caster): ShadowGeometry => {
	const size = caster.size * 1.15;
	const right = Math.SQRT1_2 * size;
	const up = Math.SQRT2 * size * 0.8;
	const paddingX = 1 + (2 * caster.primary.padding) / caster.primary.width;
	const paddingY = 1 + (2 * caster.primary.padding) / caster.primary.height;
	const width = right * paddingX;
	const height = up * paddingY;
	// Keep image axes aligned to the view and shorten the shadow around its image anchor.
	const across = (0.5 - caster.imageAnchorX) * right;
	const depth = (0.5 - caster.imageAnchorY) * up;
	return {
		width,
		height,
		paddingX,
		paddingY,
		across,
		depth,
	};
};

const isOutsideSourceFn = (
	x: number,
	y: number,
	geometry: ShadowGeometry,
	source: PointLight,
	frame: Pick<createLightFieldFx.Frame, "board" | "cellSize">,
	resolution: number,
) => {
	// Drawing and cache reuse share the exact padded quad, float32 source and filter margin.
	const halfExtent = (Math.abs(geometry.width) + Math.abs(geometry.height)) / 2;
	const dx = Math.max(
		0,
		Math.abs(x - Math.fround(source.x) * frame.cellSize) -
			halfExtent -
			frame.board.width / resolution,
	);
	const dy = Math.max(
		0,
		Math.abs(y - Math.fround(source.y) * frame.cellSize) -
			halfExtent -
			frame.board.height / resolution,
	);
	const radius = Math.fround(source.radius) * frame.cellSize;
	return dx * dx + dy * dy > radius * radius;
};

const isMovedCasterOutsideSourceFn = ({
	caster,
	geometry,
	x,
	y,
	source,
	frame,
	resolution,
}: {
	readonly caster: createLightFieldFx.Caster;
	readonly geometry: ShadowGeometry;
	readonly x: number;
	readonly y: number;
	readonly source: PointLight;
	readonly frame: Pick<createLightFieldFx.Frame, "board" | "cellSize">;
	readonly resolution: number;
}) => {
	const outsideFn = (position: { readonly x: number; readonly y: number }) => {
		const pose = readShadowPoseFn({
			x: position.x,
			y: position.y,
			offset: caster.offset,
			source,
		});
		return isOutsideSourceFn(
			pose.x * frame.cellSize + geometry.across + geometry.depth,
			pose.y * frame.cellSize - geometry.across + geometry.depth,
			geometry,
			source,
			frame,
			resolution,
		);
	};
	// The old footprint must be cleared even when the new pose is already out of range.
	return (
		outsideFn({
			x,
			y,
		}) && outsideFn(caster)
	);
};

// Exposure is selected from unoccluded energy. Each mask removes only its own
// source, while local light fills the atmospheric Sun/Moon mask independently.
const localLightCode = `
    let source=textureLoad(sources,vec2<i32>((index%64)*2,index/64),0);
    let delta=point-source.xy;
    let squared=dot(delta,delta);
    if(squared>=source.z*source.z){continue;}
    let color=textureLoad(sources,vec2<i32>((index%64)*2+1,index/64),0);
    let falloff=lightFalloff(squared,source.z,source.w);
    let tile=f32(index+1);let column=tile%uLayout.x;let row=floor(tile/uLayout.x);
    let coverage=textureSampleLevel(masks,maskSampler,(vec2<f32>(column,row)+interior)/uLayout.xy,0.0).r;
    let energy=color.rgb*falloff;
    unoccluded+=energy;
    let shadowed=energy*(1.0-0.8*coverage);
    local+=shadowed;gradedEnergy+=dot(shadowed,weights)*color.a;
`;
const groundCode = `fn groundLight(point:vec2<f32>,normalZ:f32,board:vec4<f32>,uParams:vec4<f32>,uLayout:vec4<f32>,ambientSample:vec4<f32>,policy:vec4<f32>,sources:texture_2d<f32>,masks:texture_2d<f32>,maskSampler:sampler,history:f32,progress:f32,uIndex:texture_2d<f32>,uIndexBounds:vec4<f32>,uIndexLayout:vec4<f32>)->vec3<f32>{
  let weights=vec3<f32>(0.2126,0.7152,0.0722);
  let normalized=clamp((point-board.xy)/board.zw,vec2<f32>(0.0),vec2<f32>(1.0));
  let tileUV=vec2<f32>(normalized.x,1.0-normalized.y);
  let edge=0.5/uLayout.z;
  let interior=clamp(tileUV,vec2<f32>(edge),vec2<f32>(1.0-edge));
  var local=vec3<f32>(0.0);var unoccluded=vec3<f32>(0.0);var gradedEnergy=0.0;
  var cursor=beginLightIndex(point,uIndexBounds,uIndexLayout);
  if(cursor.x<0){
    for(var index=0;index<i32(uParams.x);index++){${localLightCode}}
  }else{
    for(var candidate=0;candidate<i32(uParams.x);candidate++){
      let index=nextLightIndex(&cursor,uIndex,candidate,uIndexLayout);if(index<0){break;}
      ${localLightCode}
    }
  }
  let liveShadow=textureSampleLevel(masks,maskSampler,interior/uLayout.xy,0.0).r;
  let globalShadow=mix(history,liveShadow,progress);
  let fill=smoothstep(0.0,max(policy.g,0.00001),max(local.r,max(local.g,local.b)));
  let shadow=globalShadow*(1.0-fill);
  var ambient=ambientSample.rgb;
  let ambientEnergy=dot(ambient*(1.0-shadow),weights);
  let energy=ambientEnergy+dot(local,weights);
  var saturation=policy.r;if(energy>0.0){saturation=(ambientEnergy*policy.r+gradedEnergy)/energy;}
  let ambientPeak=max(ambient.r,max(ambient.g,ambient.b));
  if(ambientPeak>ambientSample.a){ambient*=ambientSample.a/ambientPeak;}
  let budget=max(0.0,ambientSample.a-max(ambient.r,max(ambient.g,ambient.b)));
  let peak=max(unoccluded.r,max(unoccluded.g,unoccluded.b));
  let knee=budget*0.7;let shoulder=budget-knee;
  var gain=0.0;if(budget>0.0){gain=1.0;if(peak>knee){gain=(knee+shoulder*(peak-knee)/(shoulder+peak-knee))/peak;}}
  let checker=mix(1.0,0.9,(floor(point.x)+floor(point.y))%2.0);
  let lit=(ambient*(1.0-shadow)+local*gain)*checker*mix(0.65,1.0,abs(normalZ));
  var graded=max(vec3<f32>(0.0),mix(vec3<f32>(dot(lit,weights)),lit,saturation));
  let gradedPeak=max(graded.r,max(graded.g,graded.b));if(gradedPeak>ambientSample.a){graded*=ambientSample.a/gradedPeak;}
  return graded;
}`;

/** Camera-independent cached MAX silhouettes and one native node material on the real floor. */
export const createLightFieldFx = Effect.fn("createLightFieldFx")(function* ({
	application,
	ground,
	sourceIndex,
}: {
	readonly sourceIndex?: LightSourceIndex;
	readonly application: SceneApplication;
	readonly ground: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
}) {
	const renderer = application.renderer;
	const tileSize = 512,
		maximumAtlasSize = 2048;
	const atlas = new RenderTarget(tileSize, tileSize, {
		depthBuffer: false,
	});
	atlas.texture.generateMipmaps = false;
	atlas.texture.minFilter = atlas.texture.magFilter = LinearFilter;
	const sourceTexture = new DataTexture(new Float32Array(128 * 4), 128, 1, RGBAFormat, FloatType);
	sourceTexture.generateMipmaps = false;
	sourceTexture.minFilter = sourceTexture.magFilter = NearestFilter;
	sourceTexture.needsUpdate = true;
	const atmosphere = new DataTexture(new Uint16Array(8), 2, 1, RGBAFormat, HalfFloatType);
	atmosphere.generateMipmaps = false;
	atmosphere.minFilter = atmosphere.magFilter = LinearFilter;
	atmosphere.needsUpdate = true;
	const atmosphereNode = texture(atmosphere),
		atlasNode = texture(atlas.texture),
		sourceNode = texture(sourceTexture);
	const board = uniform(new Vector4()),
		meta = uniform(new Vector4()),
		layout = uniform(new Vector4(1, 1, tileSize, 0)),
		progress = uniform(1);
	const cell = positionWorld.xy.mul(vec2(1, -1)).div(meta.y);
	const normalized = cell.sub(board.xy).div(board.zw).clamp(0, 1);
	const lutUV = normalized.mul(meta.z).add(meta.w);
	const ambient = atmosphereNode.sample(lutUV.mul(vec3(0.5, 1, 1).xy));
	const policy = atmosphereNode.sample(lutUV.mul(vec3(0.5, 1, 1).xy).add(vec3(0.5, 0, 0).xy));
	const historyTargets: RenderTarget[] = [];
	let historyIndex = 0;
	// History starts on the atlas but later changes independently; keep its sampler binding distinct.
	const historyNode = uniformTexture(atlas.texture);
	const historyUV = normalized.mul(vec3(1, -1, 1).xy).add(vec3(0, 1, 0).xy);
	const indexNode = uniformTexture(sourceIndex?.texture ?? sourceTexture);
	const indexBounds = uniform(sourceIndex?.bounds ?? new Vector4());
	const indexLayout = uniform(sourceIndex?.layout ?? new Vector4(0, 0, 0, 0));
	const shadeFn = wgslFn(groundCode, [
		wgsl(LightFalloffCode),
		wgsl(lightSourceIndexShader),
	]);
	const material = new MeshBasicNodeMaterial({
		// The real receiving surface clips contact AO without another mask target or pass.
		stencilWrite: true,
		stencilWriteMask: boardStencil.contactOcclusion,
		stencilRef: boardStencil.contactOcclusion,
		stencilFunc: AlwaysStencilFunc,
		stencilZPass: ReplaceStencilOp,
		toneMapped: false,
	});
	material.colorNode = Fn(() =>
		vec3()
			.toVar()
			.assign(
				shadeFn({
					uIndex: indexNode,
					uIndexBounds: indexBounds,
					uIndexLayout: indexLayout,
					point: cell,
					normalZ: 1,
					board,
					uParams: meta,
					uLayout: layout,
					ambientSample: ambient,
					policy,
					sources: sourceNode,
					masks: atlasNode,
					maskSampler: sampler(atlasNode),
					history: historyNode.sample(historyUV).r,
					progress,
				}),
			),
	)();
	ground.material.dispose();
	ground.material = material;
	const maskScene = new Scene(),
		maskCamera = new OrthographicCamera(0, 1, 1, 0, 1, 200000);
	maskCamera.position.set(0, 0, 100000);
	maskCamera.lookAt(0, 0, 0);
	const unitGeometry = new PlaneGeometry(1, 1);
	const blank = new Mesh(
		unitGeometry,
		new MeshBasicNodeMaterial({
			color: 0,
			depthTest: false,
			depthWrite: false,
			toneMapped: false,
		}),
	);
	maskScene.add(blank);
	const emptyMask = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat);
	emptyMask.minFilter = emptyMask.magFilter = LinearFilter;
	emptyMask.needsUpdate = true;
	type MaskCopy = {
		readonly mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
		alpha: number;
		drawTexture: Texture;
		readonly skyPenumbra: Vector4;
	};
	const copies: MaskCopy[] = [];
	const copiesByMesh = new WeakMap<object, MaskCopy>();
	const readCopyFn = (object: object | null) =>
		object === null ? undefined : copiesByMesh.get(object);
	// All atlas masks use the same 2D sampler layout. Each draw supplies its own values.
	const image = uniformTexture(emptyMask).onObjectUpdate(
		({ object }) => readCopyFn(object)?.drawTexture ?? emptyMask,
	);
	const alpha = uniform(0).onObjectUpdate(({ object }) => readCopyFn(object)?.alpha ?? 0);
	const noPenumbra = new Vector4();
	const skyPenumbra = uniform(noPenumbra).onObjectUpdate(
		({ object }) => readCopyFn(object)?.skyPenumbra ?? noPenumbra,
	);
	const maskMaterial = new MeshBasicNodeMaterial({
		transparent: true,
		depthTest: false,
		depthWrite: false,
		toneMapped: false,
		blending: CustomBlending,
		blendEquation: MaxEquation,
		blendEquationAlpha: MaxEquation,
		blendSrc: OneFactor,
		blendDst: OneFactor,
		blendSrcAlpha: OneFactor,
		blendDstAlpha: OneFactor,
	});
	maskMaterial.colorNode = Fn(() => {
		const coverage = image.r.toVar();
		// Local tiles use only the original baked mask.
		If(skyPenumbra.y.greaterThan(0), () => {
			const texcoord = uv();
			const tip = smoothstep(0.05, 1, texcoord.y.sub(skyPenumbra.x).mul(skyPenumbra.y));
			const radius = skyPenumbra.zw.mul(tip.mul(0.05));
			const baseLevel = float(0);
			const sampleOffsetFn = (x: number, y: number) =>
				image.sample(texcoord.add(radius.mul(vec2(x, y)))).level(baseLevel).r;
			const edges = sampleOffsetFn(-1, 0)
				.add(sampleOffsetFn(1, 0))
				.add(sampleOffsetFn(0, -1))
				.add(sampleOffsetFn(0, 1));
			const corners = sampleOffsetFn(-1, -1)
				.add(sampleOffsetFn(-1, 1))
				.add(sampleOffsetFn(1, -1))
				.add(sampleOffsetFn(1, 1));
			const softened = coverage.mul(4).add(edges.mul(2)).add(corners).div(16);
			coverage.assign(softened.mul(float(1).sub(tip.mul(0.55))));
		});
		return vec3(coverage.mul(alpha));
	})();
	maskMaterial.opacityNode = float(1);
	let previousKeys: readonly CoverageKey[] = [];
	let previousCellSize: number | undefined;
	let casterVersion = 0;
	let fillVersion = 0;
	let previousSamples: readonly {
		readonly geometryKey: readonly unknown[];
		readonly geometry: ShadowGeometry;
		readonly x: number;
		readonly y: number;
		readonly sourceFillVersion: number;
		readonly illumination: AtmosphereLighting;
		readonly fills: ReadonlyMap<string, number>;
	}[] = [];
	let previousGround: Float32Array | undefined;
	let sourceVersion = 0;
	let previousCoverageSourceVersion = 0;
	let previousCoverageSources: readonly unknown[] = [];
	let previousSources: readonly unknown[] = [];
	let sourceGeometryVersion = 0;
	let previousSourceGeometry: readonly unknown[] = [];
	let sourceFillVersion = 0;
	let previousFillSources: readonly unknown[] = [];
	let previousBoard = "";
	let emptyAtlas = false;
	let closed = false;
	let lastFrame: createLightFieldFx.Frame | undefined;
	const snapshotMaterial = new MeshBasicNodeMaterial({
		toneMapped: false,
	});
	const snapshotQuad = new QuadMesh(snapshotMaterial);
	const snapshotUV = uv().div(layout.xy);
	snapshotMaterial.colorNode = mix(
		historyNode.sample(uv()).rgb,
		atlasNode.sample(snapshotUV).rgb,
		progress,
	);
	const captureFx = Effect.sync(() => {
		if (closed || lastFrame === undefined) return;
		if (historyTargets.length === 0)
			for (let index = 0; index < 2; index++)
				historyTargets.push(
					new RenderTarget(tileSize, tileSize, {
						depthBuffer: false,
					}),
				);
		const next = 1 - historyIndex,
			target = historyTargets[next]!;
		const previousTarget = renderer.getRenderTarget(),
			autoClear = renderer.autoClear;
		try {
			renderer.setRenderTarget(target);
			renderer.autoClear = true;
			snapshotQuad.render(renderer);
		} finally {
			renderer.setRenderTarget(previousTarget);
			renderer.autoClear = autoClear;
		}
		historyIndex = next;
		historyNode.value = target.texture;
		progress.value = 0;
	});
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			lastFrame = undefined;
			previousSamples = [];
			previousCellSize = undefined;
			previousKeys = [];
			previousSources = [];
			previousSourceGeometry = [];
			previousCoverageSources = [];
			previousFillSources = [];
		}).pipe(
			Effect.ensuring(Effect.sync(() => atlas.dispose())),
			Effect.ensuring(Effect.sync(() => sourceTexture.dispose())),
			Effect.ensuring(Effect.sync(() => atmosphere.dispose())),
			Effect.ensuring(Effect.sync(() => material.dispose())),
			Effect.ensuring(Effect.sync(() => unitGeometry.dispose())),
			Effect.ensuring(Effect.sync(() => blank.material.dispose())),
			Effect.ensuring(Effect.sync(() => snapshotMaterial.dispose())),
			Effect.ensuring(
				Effect.suspend(() =>
					historyTargets.reduce(
						(cleanupFx, target) =>
							cleanupFx.pipe(Effect.ensuring(Effect.sync(() => target.dispose()))),
						Effect.void,
					),
				),
			),
			Effect.ensuring(Effect.sync(() => maskMaterial.dispose())),
			Effect.ensuring(Effect.sync(() => emptyMask.dispose())),
			Effect.ensuring(Effect.sync(() => maskScene.clear())),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	return {
		atmosphere,
		sourceTexture,
		readSourceVersionFn: () => sourceVersion,
		captureFx,
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Atlas preparation, invalidation and rendering publish one coherent lighting frame and restore the previous GPU target.
		updateFx: Effect.fnUntraced(function* (frame: createLightFieldFx.Frame) {
			if (closed) return;
			lastFrame = frame;
			const columns = Math.ceil(Math.sqrt(frame.sources.length + 1)),
				rows = Math.ceil((frame.sources.length + 1) / columns),
				resolution =
					frame.casters.length === 0
						? 1
						: Math.max(
								1,
								Math.min(
									tileSize,
									Math.floor(maximumAtlasSize / Math.max(columns, rows)),
								),
							);
			const boardKey = JSON.stringify([
				frame.board,
				columns,
				rows,
				resolution,
			]);
			if (previousBoard !== boardKey) {
				previousBoard = boardKey;
				previousKeys = [];
				emptyAtlas = false;
				atlas.setSize(columns * resolution, rows * resolution);
				layout.value.set(columns, rows, resolution, 0);
				progress.value = 1;
			}
			const cellSize = frame.cellSize;
			board.value.set(
				frame.board.x / cellSize,
				frame.board.y / cellSize,
				frame.board.width / cellSize,
				frame.board.height / cellSize,
			);
			meta.value.set(
				frame.sources.length,
				cellSize,
				(frame.lighting.size - 1) / frame.lighting.size,
				0.5 / frame.lighting.size,
			);
			progress.value = historyTargets.length === 0 ? 1 : (frame.lighting.shadowProgress ?? 1);
			if (previousGround !== frame.lighting.ground) {
				previousGround = frame.lighting.ground;
				atmosphere.image = {
					data: Uint16Array.from(frame.lighting.ground, (value) =>
						DataUtils.toHalfFloat(value),
					),
					width: frame.lighting.size * 2,
					height: frame.lighting.size,
				};
				atmosphere.needsUpdate = true;
			}
			const sourceKey = frame.sources.flatMap((source) => [
				source.ownerId,
				source.x,
				source.y,
				source.radius,
				source.falloff,
				source.color,
				source.intensity,
				source.saturation,
			]);
			const sourcesChanged = !equalValuesFn(previousSources, sourceKey);
			if (sourcesChanged) {
				// Table publication includes photometry; coverage and fill have narrower inputs.
				const geometryKey = frame.sources.flatMap((source) => [
					source.ownerId,
					source.x,
					source.y,
					source.radius,
				]);
				if (!equalValuesFn(previousSourceGeometry, geometryKey)) {
					previousSourceGeometry = geometryKey;
					sourceGeometryVersion++;
				}
				const fillKey = frame.sources.flatMap((source) => [
					source.ownerId,
					source.x,
					source.y,
					source.radius,
					source.falloff,
					source.color,
					source.intensity,
				]);
				if (!equalValuesFn(previousFillSources, fillKey)) {
					previousFillSources = fillKey;
					sourceFillVersion++;
				}
				previousSources = sourceKey;
				sourceVersion++;
				const height = Math.max(1, Math.ceil(frame.sources.length / 64)),
					data = new Float32Array(128 * height * 4);
				for (const [index, source] of frame.sources.entries()) {
					const energy = readLightRadianceFn(source);
					data.set(
						[
							source.x,
							source.y,
							source.radius,
							LightFalloffProfiles[source.falloff].index,
							energy.red,
							energy.green,
							energy.blue,
							source.saturation,
						],
						index * 8,
					);
				}
				// Retire native storage before resizing; floor and fog nodes keep the shared Texture identity.
				if (sourceTexture.image.height !== height) sourceTexture.dispose();
				sourceTexture.image = {
					data,
					width: 128,
					height,
				};
				sourceTexture.needsUpdate = true;
			}
			let castersChanged =
				previousCellSize !== cellSize || previousSamples.length !== frame.casters.length;
			let passiveMotion = !castersChanged;
			const moves: {
				readonly caster: createLightFieldFx.Caster;
				readonly geometry: ShadowGeometry;
				readonly x: number;
				readonly y: number;
			}[] = [];
			let fillsChanged = false;
			const samples = frame.casters.map((caster, index) => {
				const geometryKey = [
					caster.key,
					caster.ownerId,
					caster.imageAnchorX,
					caster.imageAnchorY,
					caster.imageTop,
					caster.size,
					caster.alpha,
					caster.primary.texture.uuid,
					caster.primary.width,
					caster.primary.height,
					caster.primary.padding,
					caster.offset?.x,
					caster.offset?.y,
				];
				const previous = previousSamples[index];
				const sameGeometry =
					previous !== undefined && equalValuesFn(previous.geometryKey, geometryKey);
				const geometry = sameGeometry ? previous.geometry : readShadowGeometryFn(caster);
				const moved =
					previous !== undefined && (previous.x !== caster.x || previous.y !== caster.y);
				if (!sameGeometry || moved) castersChanged = true;
				if (
					!sameGeometry ||
					(moved && frame.sources.some((source) => source.ownerId === caster.ownerId))
				)
					passiveMotion = false;
				if (moved)
					moves.push({
						caster,
						geometry,
						x: previous.x,
						y: previous.y,
					});
				const illumination = frame.lighting.sampleFn(
					(caster.x * cellSize - frame.board.x) / frame.board.width,
					(caster.y * cellSize - frame.board.y) / frame.board.height,
				);
				// Exact receiver inputs own fill; Sun pose, image size and camera motion do not.
				const fills =
					previous !== undefined &&
					previous.sourceFillVersion === sourceFillVersion &&
					previous.x === caster.x &&
					previous.y === caster.y &&
					previous.illumination.board.color === illumination.board.color &&
					previous.illumination.board.intensity === illumination.board.intensity &&
					previous.illumination.shadowCapacity === illumination.shadowCapacity
						? previous.fills
						: readShadowFillFn({
								x: caster.x,
								y: caster.y,
								ambient: illumination.board,
								sources: frame.sources,
								capacity: illumination.shadowCapacity,
							});
				if (
					previous === undefined ||
					(fills !== previous.fills &&
						(fills.size !== previous.fills.size ||
							[
								...fills,
							].some(([ownerId, fill]) => previous.fills.get(ownerId) !== fill)))
				) {
					fillsChanged = true;
					// A changed stationary receiver is not explained by passive translation.
					if (!moved) passiveMotion = false;
				}
				return {
					caster,
					geometryKey,
					geometry,
					x: caster.x,
					y: caster.y,
					sourceFillVersion,
					illumination,
					fills,
				};
			});
			if (castersChanged) casterVersion++;
			// Combined source/caster changes retain the existing whole-field fallback.
			// biome-ignore lint/plugin/review-if-heavy-block: Board layout, sources, caster geometry and fill are independent invalidation guards; combined changes retain the conservative fallback.
			if (sourceVersion !== previousCoverageSourceVersion && castersChanged)
				passiveMotion = false;
			if (fillsChanged) fillVersion++;
			// Compare against the last successful coverage, not the already-published source table.
			// The eight source-key fields above retain exact order and physical owner identity.
			let changedSourceIndex: number | undefined;
			const singleSourceChange =
				!castersChanged &&
				sourceVersion !== previousCoverageSourceVersion &&
				sourceKey.length === previousCoverageSources.length &&
				sourceKey.every((value, index) => {
					if (value === previousCoverageSources[index]) return true;
					if (index % 8 === 0) return false;
					const sourceIndex = Math.floor(index / 8);
					changedSourceIndex ??= sourceIndex;
					return changedSourceIndex === sourceIndex;
				}) &&
				changedSourceIndex !== undefined;
			const bodies = samples.flatMap(({ illumination }) => [
				illumination.bodies.length,
				...illumination.bodies.flatMap(({ angle, strength }) => [
					angle,
					strength,
				]),
			]);
			maskCamera.left = frame.board.x;
			maskCamera.right = frame.board.x + frame.board.width;
			maskCamera.bottom = frame.board.y;
			maskCamera.top = frame.board.y + frame.board.height;
			maskCamera.updateProjectionMatrix();
			blank.position.set(
				frame.board.x + frame.board.width / 2,
				frame.board.y + frame.board.height / 2,
				-1,
			);
			blank.scale.set(frame.board.width, frame.board.height, 1);
			const nextKeys: CoverageKey[] = [];
			const previousTarget = renderer.getRenderTarget(),
				autoClear = renderer.autoClear;
			try {
				renderer.autoClear = false;
				if (frame.casters.length === 0) {
					// All tiles share empty coverage. Clear once, without coupling it to lamp revisions
					// or replacing the live atlas/history bindings used by an atmospheric handoff.
					if (!emptyAtlas) {
						atlas.viewport.set(0, 0, atlas.width, atlas.height);
						atlas.scissorTest = false;
						renderer.setRenderTarget(atlas);
						renderer.render(maskScene, maskCamera);
						emptyAtlas = true;
					}
					previousKeys = [];
					previousSamples = samples;
					previousCoverageSourceVersion = sourceVersion;
					previousCoverageSources = sourceKey;
					previousCellSize = cellSize;
					return;
				}
				emptyAtlas = false;
				for (let tile = 0; tile <= frame.sources.length; tile++) {
					const source = tile === 0 ? undefined : frame.sources[tile - 1];
					const tilePolicy = match(source)
						.with(undefined, () => ({
							ownerId: undefined,
							// Only the atmospheric union depends on moving Sun/Moon bodies.
							key: [
								...frame.lighting.bodyKey,
								...bodies,
							],
							softenTip: true,
							readPosesFn: ({ caster, illumination }: (typeof samples)[number]) => ({
								fill: 0,
								poses: illumination.bodies.map((body) => ({
									x:
										caster.x +
										Math.cos((body.angle * Math.PI) / 180) * 0.2 +
										(caster.offset?.x ?? 0) / 100,
									y:
										caster.y +
										Math.sin((body.angle * Math.PI) / 180) * 0.2 +
										(caster.offset?.y ?? 0) / 100,
									alpha: body.strength,
								})),
							}),
						}))
						.otherwise((source) => ({
							ownerId: source.ownerId,
							key: [],
							softenTip: false,
							readPosesFn: ({ caster, fills }: (typeof samples)[number]) => {
								const fill = fills.get(source.ownerId) ?? 0;
								if (fill >= 1) return undefined;
								return {
									fill,
									poses: [
										readShadowPoseFn({
											x: caster.x,
											y: caster.y,
											offset: caster.offset,
											source,
										}),
									],
								};
							},
						}));
					const previous = previousKeys[tile];
					// Passive XY motion may retain a tile only when both old and new padded
					// silhouettes are outside its disk. Other caster changes keep the fallback.
					const retainLocal =
						source !== undefined &&
						previous !== undefined &&
						passiveMotion &&
						moves.every((move) =>
							isMovedCasterOutsideSourceFn({
								...move,
								source,
								frame,
								resolution,
							}),
						);
					const retainSourceChange =
						source !== undefined &&
						previous !== undefined &&
						singleSourceChange &&
						tile - 1 !== changedSourceIndex &&
						(sourceGeometryVersion !== previous[0] || !retainLocal) &&
						samples.every(({ caster, geometry, fills }, index) => {
							if (
								caster.alpha <= 0 ||
								caster.ownerId === source.ownerId ||
								(fills.get(source.ownerId) ?? 0) ===
									(previousSamples[index]?.fills.get(source.ownerId) ?? 0)
							)
								return true;
							const pose = readShadowPoseFn({
								x: caster.x,
								y: caster.y,
								offset: caster.offset,
								source,
							});
							return isOutsideSourceFn(
								pose.x * cellSize + geometry.across + geometry.depth,
								pose.y * cellSize - geometry.across + geometry.depth,
								geometry,
								source,
								frame,
								resolution,
							);
						});
					const retainInputs = retainLocal || retainSourceChange;
					const localFillVersion = retainInputs ? previous[3] : fillVersion;
					const key: CoverageKey = [
						source === undefined ? 0 : sourceGeometryVersion,
						tilePolicy.ownerId,
						retainInputs ? previous[2] : casterVersion,
						source === undefined ? 0 : localFillVersion,
						...tilePolicy.key,
						...frame.lighting.policyKey,
					];
					nextKeys.push(key);
					// Retained tiles acknowledge the shared geometry revision only on success below.
					if (
						previous !== undefined &&
						previous.length === key.length &&
						key.every((value, index) =>
							index === 0 && retainSourceChange ? true : value === previous[index],
						)
					)
						continue;
					try {
						let used = 0;
						for (const sampled of samples) {
							const { caster } = sampled;
							if (caster.alpha <= 0 || tilePolicy.ownerId === caster.ownerId)
								continue;
							const shadow = tilePolicy.readPosesFn(sampled);
							if (shadow === undefined) continue;
							const { fill, poses } = shadow;
							for (const pose of poses) {
								if (pose.alpha <= 0) continue;
								const { width, height, paddingX, paddingY, across, depth } =
									sampled.geometry;
								const x = pose.x * cellSize + across + depth;
								const y = pose.y * cellSize - across + depth;
								if (
									source !== undefined &&
									isOutsideSourceFn(
										x,
										y,
										sampled.geometry,
										source,
										frame,
										resolution,
									)
								)
									continue;
								let copy = copies[used++];
								if (copy === undefined) {
									const mesh = new Mesh(unitGeometry, maskMaterial);
									mesh.matrixAutoUpdate = false;
									maskScene.add(mesh);
									copy = {
										mesh,
										alpha: 0,
										drawTexture: emptyMask,
										skyPenumbra: new Vector4(),
									};
									copiesByMesh.set(mesh, copy);
									copies.push(copy);
								}
								copy.mesh.visible = true;
								copy.drawTexture = caster.primary.texture;
								copy.alpha = caster.alpha * pose.alpha * (1 - fill);
								if (tilePolicy.softenTip && caster.imageTop < caster.imageAnchorY) {
									// Artwork bounds are top-down and exclude the baked padding.
									copy.skyPenumbra.set(
										0.5 + (0.5 - caster.imageAnchorY) / paddingY,
										paddingY / (caster.imageAnchorY - caster.imageTop),
										1 / paddingX,
										1 / paddingY,
									);
								} else {
									copy.skyPenumbra.y = 0;
								}
								copy.mesh.matrix.set(
									width,
									-height,
									0,
									x,
									-width,
									-height,
									0,
									y,
									0,
									0,
									1,
									0,
									0,
									0,
									0,
									1,
								);
							}
						}
						atlas.viewport.set(
							(tile % columns) * resolution,
							Math.floor(tile / columns) * resolution,
							resolution,
							resolution,
						);
						atlas.scissor.copy(atlas.viewport);
						atlas.scissorTest = true;
						renderer.setRenderTarget(atlas);
						renderer.render(maskScene, maskCamera);
					} finally {
						for (const copy of copies) {
							copy.mesh.visible = false;
							copy.drawTexture = emptyMask;
						}
						image.value = emptyMask;
					}
				}
			} catch (error) {
				// A failed submission may already have changed atlas pixels, even if the next
				// update returns to the last successful frame instead of retrying this one.
				previousKeys = [];
				emptyAtlas = false;
				throw error;
			} finally {
				renderer.setRenderTarget(previousTarget);
				renderer.autoClear = autoClear;
			}
			previousKeys = nextKeys;
			// A rejected submission must not acknowledge new poses while keeping old tile pixels.
			previousSamples = samples;
			previousCoverageSourceVersion = sourceVersion;
			previousCoverageSources = sourceKey;
			previousCellSize = cellSize;
		}),
		closeFx: closeExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	} satisfies createLightFieldFx.Owner;
});
