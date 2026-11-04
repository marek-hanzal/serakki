import { Effect } from "effect";
import {
	DataTexture,
	DataUtils,
	HalfFloatType,
	LinearFilter,
	Mesh,
	MeshBasicNodeMaterial,
	PlaneGeometry,
	QuadMesh,
	RenderTarget,
	RGBAFormat,
	Vector4,
	type Texture,
	type Scene,
	type WebGPURenderer,
} from "three/webgpu";
import {
	Fn,
	output,
	positionGeometry,
	positionWorld,
	sampler,
	texture,
	uniform,
	uv,
	vec2,
	vec4,
	wgsl,
	wgslFn,
} from "three/tsl";
import type { SceneView } from "~/tile-rendering/type/SceneView";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";

export namespace createAtmosphereFogFx {
	export interface Frame {
		readonly board: SurfaceLayout;
		readonly field: Float32Array;
		readonly fieldSize: number;
		readonly height: number;
		readonly sources: Texture;
		readonly sourceCount: number;
		readonly sourceVersion: number;
	}
	export interface Owner {
		readonly updateFx: (frame: Frame | undefined) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

// Cell units throughout. Fixed low slices retain a .05-cell layer beside a 4-cell front.
const heights = [
	0,
	0.025,
	0.05,
	0.1,
	0.2,
	0.4,
	0.8,
	1.6,
	2.8,
	4,
] as const;
const heightCode = `fn fogHeight(index:i32)->f32 {
  let levels=array<f32,10>(${heights.map((height) => `${height.toFixed(3)}`).join(",")});
  return levels[clamp(index,0,9)];
}`;
const lightCode = `fn fogIrradiance(coordinate:vec2<f32>, board:vec4<f32>, uParams:vec4<f32>, field:texture_2d<f32>, fieldSampler:sampler, sources:texture_2d<f32>)->vec4<f32> {
  let point=board.xy+coordinate*board.zw;
  let lut=coordinate*uParams.z+uParams.w;
  let density=textureSampleLevel(field,fieldSampler,vec2<f32>(lut.x*.5,lut.y),0.0).r;
  var energy=textureSampleLevel(field,fieldSampler,vec2<f32>(.5+lut.x*.5,lut.y),0.0).rgb/max(density,0.000001);
  for(var index=0;index<i32(uParams.x);index++) {
    let source=textureLoad(sources,vec2<i32>((index%64)*2,index/64),0);
    let delta=point-source.xy; let squared=dot(delta,delta);
    if(squared>=source.z*source.z) {continue;}
    let fraction=squared/(source.z*source.z);let window=1.0-fraction*fraction;
    energy+=textureLoad(sources,vec2<i32>((index%64)*2+1,index/64),0).rgb*window*window/(1.0+squared);
  }
  return vec4<f32>(energy,1.0);
}`;
const integrateCode = `fn fogIntegrate(coordinate:vec2<f32>, board:vec4<f32>, view:vec4<f32>, viewport:vec4<f32>, uParams:vec4<f32>, field:texture_2d<f32>, fieldSampler:sampler, light:texture_2d<f32>, lightSampler:sampler)->vec4<f32> {
  let tile=floor(coordinate*vec2<f32>(5.0,2.0));
  let endpoint=fogHeight(i32(tile.y)*5+i32(tile.x));
  let screen=fract(coordinate*vec2<f32>(5.0,2.0))*viewport.xy;
  let horizontal=(screen.x-view.x)/(view.z*uParams.y);
  let vertical=(screen.y-view.y)/(view.z*uParams.y);
  let base=vec2<f32>(horizontal*.7071067812+vertical*1.4142135624,-horizontal*.7071067812+vertical*1.4142135624);
  let enter=(board.xy-base)/1.2247448714;let leave=(board.xy+board.zw-base)/1.2247448714;
  let low=max(max(enter.x,enter.y),endpoint);let high=min(min(leave.x,leave.y),view.w);
  if(high<=low) {return vec4<f32>(0.0,0.0,0.0,1.0);}
  var scattering=vec3<f32>(0.0);var transmission=1.0;
  // Cubic segment boundaries resolve thin ground layers without marching camera distance.
  for(var index=15;index>=0;index--) {
    let a=f32(index)/16.0;let b=f32(index+1)/16.0;
    let near=low+(high-low)*a*a*a;let far=low+(high-low)*b*b*b;
    let z=(near+far)*.5;
    let point=base+z*1.2247448714;
    let normalized=clamp((point-board.xy)/board.zw,vec2<f32>(0.0),vec2<f32>(1.0));
    let lut=normalized*uParams.z+uParams.w;
    let fog=textureSampleLevel(field,fieldSampler,vec2<f32>(lut.x*.5,lut.y),0.0);
    if(fog.r<=0.000001) {continue;}
    let height=fog.g/fog.r;
    let edges=min(point-board.xy,board.xy+board.zw-point);
    let edge=smoothstep(0.0,.4,min(edges.x,edges.y));
    let density=fog.r*(1.0-smoothstep(0.0,height,z))*edge;
    let segment=1.0-exp(-density*(far-near)*2.0);
    let lightSize=vec2<f32>(textureDimensions(light));
    let lightUV=(normalized*(lightSize-1.0)+.5)/lightSize;
    let illumination=textureSampleLevel(light,lightSampler,lightUV,0.0).rgb;
    scattering+=transmission*segment*illumination;
    transmission*=1.0-segment;
  }
  return vec4<f32>(scattering,transmission);
}`;
const sampleCode = `fn fogSample(coordinate:vec2<f32>,height:f32,atlas:texture_2d<f32>,atlasSampler:sampler)->vec4<f32> {
  var index=0;
  for(var next=1;next<9;next++) {if(height>=fogHeight(next)){index=next;}}
  let fraction=clamp((height-fogHeight(index))/(fogHeight(index+1)-fogHeight(index)),0.0,1.0);
  let size=vec2<f32>(textureDimensions(atlas))/vec2<f32>(5.0,2.0);
  let interior=(clamp(coordinate,vec2<f32>(0.0),vec2<f32>(1.0))*(size-1.0)+.5)/size;
  let first=(vec2<f32>(f32(index%5),f32(index/5))+interior)/vec2<f32>(5.0,2.0);
  let second=(vec2<f32>(f32((index+1)%5),f32((index+1)/5))+interior)/vec2<f32>(5.0,2.0);
  return mix(textureSampleLevel(atlas,atlasSampler,first,0.0),textureSampleLevel(atlas,atlasSampler,second,0.0),fraction);
}`;

/** Lazy, unshadowed volume: one XY light bake, then a bounded orthographic integral shared by all receivers. */
export const createAtmosphereFogFx = Effect.fn("createAtmosphereFogFx")(function* (application: {
	readonly renderer: WebGPURenderer;
	readonly scene: Scene;
	readonly backgroundScene: Scene;
	readonly view: SceneView;
	readonly screen: {
		readonly width: number;
		readonly height: number;
	};
}) {
	const createResourcesFx = Effect.sync(() => {
		const field = new DataTexture(new Uint16Array(8), 2, 1, RGBAFormat, HalfFloatType);
		field.generateMipmaps = false;
		field.minFilter = field.magFilter = LinearFilter;
		field.needsUpdate = true;
		const lightTarget = new RenderTarget(1, 1, {
			depthBuffer: false,
			type: HalfFloatType,
		});
		const integralTarget = new RenderTarget(5, 2, {
			depthBuffer: false,
			type: HalfFloatType,
		});
		for (const target of [
			lightTarget,
			integralTarget,
		]) {
			target.texture.generateMipmaps = false;
			target.texture.minFilter = target.texture.magFilter = LinearFilter;
		}
		const fieldNode = texture(field),
			lightNode = texture(lightTarget.texture),
			integralNode = texture(integralTarget.texture);
		const sources = texture(field);
		const board = uniform(new Vector4()),
			view = uniform(new Vector4()),
			viewport = uniform(new Vector4()),
			uParams = uniform(new Vector4());
		const lightFn = wgslFn(lightCode);
		const integrateFn = wgslFn(integrateCode, [
			wgsl(heightCode),
		]);
		const sampleFn = wgslFn(sampleCode, [
			wgsl(heightCode),
		]);
		const lightMaterial = new MeshBasicNodeMaterial({
			fog: false,
			toneMapped: false,
		});
		lightMaterial.fragmentNode = lightFn({
			coordinate: uv(),
			board,
			uParams,
			field: fieldNode,
			fieldSampler: sampler(fieldNode),
			sources,
		});
		const integralMaterial = new MeshBasicNodeMaterial({
			fog: false,
			toneMapped: false,
		});
		integralMaterial.fragmentNode = integrateFn({
			coordinate: uv(),
			board,
			view,
			viewport,
			uParams,
			field: fieldNode,
			fieldSampler: sampler(fieldNode),
			light: lightNode,
			lightSampler: sampler(lightNode),
		});
		const lightQuad = new QuadMesh(lightMaterial),
			integralQuad = new QuadMesh(integralMaterial);
		const world = positionWorld;
		const screen = vec2(
			world.x.add(world.y).mul(Math.SQRT1_2).mul(view.z).add(view.x),
			world.x
				.sub(world.y)
				.mul(Math.SQRT1_2 / 2)
				.sub(world.z.mul(Math.sqrt(3) / 2))
				.mul(view.z)
				.add(view.y),
		).div(viewport.xy);
		const mist = Fn(() =>
			vec4()
				.toVar()
				.assign(
					sampleFn({
						coordinate: screen,
						height: world.z.div(uParams.y).max(0),
						atlas: integralNode,
						atlasSampler: sampler(integralNode),
					}),
				),
		)();
		const fogNode = vec4(output.rgb.mul(mist.a).add(mist.rgb), output.a);
		const backdrop = Fn(() =>
			vec4()
				.toVar()
				.assign(
					sampleFn({
						coordinate: vec2(uv().x, uv().y.oneMinus()),
						height: 0,
						atlas: integralNode,
						atlasSampler: sampler(integralNode),
					}),
				),
		)();
		const backdropMaterial = new MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			depthTest: false,
			fog: false,
			toneMapped: false,
		});
		backdropMaterial.vertexNode = vec4(positionGeometry.xy, 0, 1);
		backdropMaterial.colorNode = backdrop.rgb.div(backdrop.a.oneMinus().max(0.000001));
		backdropMaterial.opacityNode = backdrop.a.oneMinus();
		const backdropMesh = new Mesh(new PlaneGeometry(2, 2), backdropMaterial);
		backdropMesh.name = "AtmosphereMist";
		backdropMesh.frustumCulled = false;
		backdropMesh.renderOrder = 2000;
		application.backgroundScene.add(backdropMesh);
		application.scene.fogNode = fogNode;
		let previousField: Float32Array | undefined;
		let previousKey = "";
		let previousLightKey = "";
		return {
			updateFx: (frame: createAtmosphereFogFx.Frame) =>
				Effect.sync(() => {
					const layout = frame.board,
						cell = layout.cellSize;
					const width = application.screen.width,
						height = application.screen.height;
					const key = JSON.stringify([
						frame.sourceVersion,
						frame.sourceCount,
						frame.height,
						layout,
						application.view,
						width,
						height,
					]);
					if (previousField === frame.field && previousKey === key) return;
					previousKey = key;
					const fieldChanged = previousField !== frame.field;
					if (fieldChanged) {
						previousField = frame.field;
						field.image = {
							data: Uint16Array.from(frame.field, (value) =>
								DataUtils.toHalfFloat(value),
							),
							width: frame.fieldSize * 2,
							height: frame.fieldSize,
						};
						field.needsUpdate = true;
					}
					board.value.set(
						layout.x / cell,
						layout.y / cell,
						layout.width / cell,
						layout.height / cell,
					);
					view.value.set(
						application.view.x,
						application.view.y,
						application.view.scale,
						frame.height,
					);
					viewport.value.set(width, height, 0, 0);
					uParams.value.set(
						frame.sourceCount,
						cell,
						(frame.fieldSize - 1) / frame.fieldSize,
						0.5 / frame.fieldSize,
					);
					sources.value = frame.sources;
					lightTarget.setSize(
						Math.min(257, Math.max(33, Math.ceil((layout.width / cell) * 4) + 1)),
						Math.min(257, Math.max(33, Math.ceil((layout.height / cell) * 4) + 1)),
					);
					const scale = Math.min(
						application.renderer.getPixelRatio() / 4,
						256 / Math.max(width, height),
					);
					integralTarget.setSize(
						5 * Math.max(1, Math.ceil(width * scale)),
						2 * Math.max(1, Math.ceil(height * scale)),
					);
					const renderer = application.renderer,
						previousTarget = renderer.getRenderTarget(),
						autoClear = renderer.autoClear;
					try {
						renderer.autoClear = true;
						const lightKey = JSON.stringify([
							frame.sourceVersion,
							frame.sourceCount,
							layout,
						]);
						if (fieldChanged || lightKey !== previousLightKey) {
							previousLightKey = lightKey;
							renderer.setRenderTarget(lightTarget);
							lightQuad.render(renderer);
						}
						renderer.setRenderTarget(integralTarget);
						integralQuad.render(renderer);
					} finally {
						renderer.setRenderTarget(previousTarget);
						renderer.autoClear = autoClear;
					}
				}),
			closeFx: Effect.sync(() => {
				application.scene.fogNode = null;
				backdropMesh.removeFromParent();
			}).pipe(
				Effect.ensuring(Effect.sync(() => field.dispose())),
				Effect.ensuring(Effect.sync(() => lightTarget.dispose())),
				Effect.ensuring(Effect.sync(() => integralTarget.dispose())),
				Effect.ensuring(Effect.sync(() => lightMaterial.dispose())),
				Effect.ensuring(Effect.sync(() => integralMaterial.dispose())),
				Effect.ensuring(Effect.sync(() => backdropMaterial.dispose())),
				Effect.ensuring(Effect.sync(() => backdropMesh.geometry.dispose())),
			),
		};
	});
	let resources: Effect.Success<typeof createResourcesFx> | undefined;
	let closed = false;
	const closeExitFx = yield* Effect.cached(
		Effect.suspend(() => {
			closed = true;
			const retiring = resources;
			resources = undefined;
			return retiring?.closeFx ?? Effect.void;
		}).pipe(Effect.exit, Effect.uninterruptible),
	);
	return {
		updateFx: Effect.fnUntraced(function* (frame: createAtmosphereFogFx.Frame | undefined) {
			if (closed) return;
			if (frame === undefined) {
				const retiring = resources;
				resources = undefined;
				yield* retiring?.closeFx ?? Effect.void;
				return;
			}
			resources ??= yield* createResourcesFx;
			yield* resources.updateFx(frame);
		}, Effect.uninterruptible),
		closeFx: closeExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	} satisfies createAtmosphereFogFx.Owner;
});
