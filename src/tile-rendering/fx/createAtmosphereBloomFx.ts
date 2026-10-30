import { Effect } from "effect";
import {
	BlurFilterPass,
	Filter,
	Matrix,
	Rectangle,
	Texture,
	TexturePool,
	UniformGroup,
	defaultFilterVert,
	type BufferImageSource,
	type Container,
} from "pixi.js";
import type { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";

export namespace createAtmosphereBloomFx {
	export interface Frame extends Pick<createLightFieldFx.Frame, "width" | "height" | "board"> {
		readonly enabled: boolean;
	}
	export interface Owner {
		readonly updateFx: (frame: Frame) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const wgslVertex = `
struct GlobalFilterUniforms {
  uInputSize:vec4<f32>,uInputPixel:vec4<f32>,uInputClamp:vec4<f32>,
  uOutputFrame:vec4<f32>,uGlobalFrame:vec4<f32>,uOutputTexture:vec4<f32>,
};
@group(0) @binding(0) var<uniform> gfu:GlobalFilterUniforms;
@group(0) @binding(1) var uTexture:texture_2d<f32>;
@group(0) @binding(2) var uSampler:sampler;
struct VertexOutput{@builtin(position) position:vec4<f32>,@location(0) uv:vec2<f32>,};
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>)->VertexOutput{
  var p=aPosition*gfu.uOutputFrame.zw+gfu.uOutputFrame.xy;
  p.x=p.x*2.0/gfu.uOutputTexture.x-1.0;
  p.y=p.y*2.0*gfu.uOutputTexture.z/gfu.uOutputTexture.y-gfu.uOutputTexture.z;
  return VertexOutput(vec4<f32>(p,0.0,1.0),aPosition*gfu.uOutputFrame.zw*gfu.uInputSize.zw);
}`;
const extractFragment = `
precision highp float;
in vec2 vTextureCoord;out vec4 finalColor;
uniform sampler2D uTexture;uniform sampler2D uAtmosphere;
uniform vec4 uInputSize;uniform vec4 uBoardX;uniform vec4 uBoardY;uniform vec2 uFieldSize;
void main(){
  vec4 source=texture(uTexture,vTextureCoord);
  vec3 screen=vec3(vTextureCoord*uInputSize.xy,1.0);
  vec2 board=clamp(vec2(dot(screen,uBoardX.xyz),dot(screen,uBoardY.xyz)),0.0,1.0);
  vec2 field=vec2(.5,0.0)+(board*(uFieldSize-1.0)+.5)/vec2(uFieldSize.x*2.0,uFieldSize.y);
  float strength=texture(uAtmosphere,field).b;
  vec3 energy=pow(source.rgb/max(source.a,.00001),vec3(2.2));
  finalColor=vec4(energy*source.a*strength,0.0);
}`;
const extractWgsl = `${wgslVertex}
struct BloomUniforms{uBoardX:vec4<f32>,uBoardY:vec4<f32>,uFieldSize:vec2<f32>,};
@group(1) @binding(0) var<uniform> bloomUniforms:BloomUniforms;
@group(1) @binding(1) var uAtmosphere:texture_2d<f32>;
@group(1) @binding(2) var uAtmosphereSampler:sampler;
@fragment fn mainFragment(@location(0) uv:vec2<f32>)->@location(0) vec4<f32>{
  let source=textureSample(uTexture,uSampler,uv);
  let screen=vec3<f32>(uv*gfu.uInputSize.xy,1.0);
  let board=clamp(vec2<f32>(dot(screen,bloomUniforms.uBoardX.xyz),dot(screen,bloomUniforms.uBoardY.xyz)),vec2<f32>(0.0),vec2<f32>(1.0));
  let size=bloomUniforms.uFieldSize;
  let field=vec2<f32>(.5,0.0)+(board*(size-1.0)+.5)/vec2<f32>(size.x*2.0,size.y);
  let strength=textureSample(uAtmosphere,uAtmosphereSampler,field).b;
  let energy=pow(source.rgb/max(source.a,.00001),vec3<f32>(2.2));
  return vec4<f32>(energy*source.a*strength,0.0);
}`;
const combineFragment = `
precision highp float;
in vec2 vTextureCoord;out vec4 finalColor;
uniform sampler2D uTexture;uniform sampler2D uGlow;uniform vec2 uGlowScale;uniform vec4 uGlowClamp;
void main(){
  vec4 source=texture(uTexture,vTextureCoord);
  vec3 energy=pow(source.rgb/max(source.a,.00001),vec3(2.2));
  vec3 glow=texture(uGlow,clamp(vTextureCoord*uGlowScale,uGlowClamp.xy,uGlowClamp.zw)).rgb;
  vec3 color=pow(1.0-(1.0-energy)*exp(-glow),vec3(1.0/2.2));
  finalColor=vec4(color*source.a,source.a);
}`;
const combineWgsl = `${wgslVertex}
struct BloomUniforms{uGlowClamp:vec4<f32>,uGlowScale:vec2<f32>,};
@group(1) @binding(0) var<uniform> bloomUniforms:BloomUniforms;
@group(1) @binding(1) var uGlow:texture_2d<f32>;
@group(1) @binding(2) var uGlowSampler:sampler;
@fragment fn mainFragment(@location(0) uv:vec2<f32>)->@location(0) vec4<f32>{
  let source=textureSample(uTexture,uSampler,uv);
  let energy=pow(source.rgb/max(source.a,.00001),vec3<f32>(2.2));
  let glow=textureSample(uGlow,uGlowSampler,clamp(uv*bloomUniforms.uGlowScale,bloomUniforms.uGlowClamp.xy,bloomUniforms.uGlowClamp.zw)).rgb;
  let color=pow(vec3<f32>(1.0)-(vec3<f32>(1.0)-energy)*exp(-glow),vec3<f32>(1.0/2.2));
  return vec4<f32>(color*source.a,source.a);
}`;

/** Borrows the light field's LUT; keeps the sharp scene and its coverage separate from optical glow. */
export const createAtmosphereBloomFx = Effect.fn("createAtmosphereBloomFx")(function* ({
	container,
	atmosphereSource,
}: {
	readonly container: Container;
	readonly atmosphereSource: BufferImageSource;
}) {
	const extractionUniforms = new UniformGroup({
		uBoardX: {
			value: new Float32Array(4),
			type: "vec4<f32>",
		},
		uBoardY: {
			value: new Float32Array(4),
			type: "vec4<f32>",
		},
		uFieldSize: {
			value: new Float32Array(2),
			type: "vec2<f32>",
		},
	});
	const combineUniforms = new UniformGroup({
		uGlowClamp: {
			value: new Float32Array(4),
			type: "vec4<f32>",
		},
		uGlowScale: {
			value: new Float32Array(2),
			type: "vec2<f32>",
		},
	});
	const extraction = Filter.from({
		gl: {
			vertex: defaultFilterVert,
			fragment: extractFragment,
		},
		gpu: {
			vertex: {
				source: extractWgsl,
				entryPoint: "mainVertex",
			},
			fragment: {
				source: extractWgsl,
				entryPoint: "mainFragment",
			},
		},
		resources: {
			bloomUniforms: extractionUniforms,
			uAtmosphere: atmosphereSource,
			uAtmosphereSampler: atmosphereSource.style,
		},
	});
	const bloom = Filter.from({
		gl: {
			vertex: defaultFilterVert,
			fragment: combineFragment,
		},
		gpu: {
			vertex: {
				source: combineWgsl,
				entryPoint: "mainVertex",
			},
			fragment: {
				source: combineWgsl,
				entryPoint: "mainFragment",
			},
		},
		resources: {
			bloomUniforms: combineUniforms,
			uGlow: Texture.EMPTY.source,
			uGlowSampler: Texture.EMPTY.source.style,
		},
		resolution: "inherit",
	});
	const horizontal = new BlurFilterPass({
		horizontal: true,
		strength: 1,
		quality: 1,
		kernelSize: 15,
	});
	const vertical = new BlurFilterPass({
		horizontal: false,
		strength: 1,
		quality: 1,
		kernelSize: 15,
	});
	const inverse = new Matrix();
	const area = new Rectangle();
	let closed = false;
	bloom.enabled = false;
	bloom.apply = (manager, input, output, clear) => {
		const resolution = Math.min(1, 512 / Math.max(input.frame.width, input.frame.height));
		// Adjacent low-resolution texels form a continuous blur. Sparse wide taps repeat sharp edges.
		horizontal.strength = vertical.strength = 1 / resolution;
		const first = TexturePool.getOptimalTexture({
			width: input.frame.width,
			height: input.frame.height,
			resolution,
			format: "rgba16float",
			scaleMode: "linear",
		});
		let second: Texture | undefined;
		try {
			second = TexturePool.getOptimalTexture({
				width: input.frame.width,
				height: input.frame.height,
				resolution,
				format: "rgba16float",
				scaleMode: "linear",
			});
			manager.applyFilter(extraction, input, first, true);
			horizontal.apply(manager, first, second, true);
			vertical.apply(manager, second, first, true);
			combineUniforms.uniforms.uGlowScale.set([
				input.source.width / first.source.width,
				input.source.height / first.source.height,
			]);
			combineUniforms.uniforms.uGlowClamp.set([
				0.5 / first.source.pixelWidth,
				0.5 / first.source.pixelHeight,
				(first.frame.width - 0.5 / resolution) / first.source.width,
				(first.frame.height - 0.5 / resolution) / first.source.height,
			]);
			bloom.resources.uGlow = first.source;
			bloom.resources.uGlowSampler = first.source.style;
			manager.applyFilter(bloom, input, output, clear);
		} finally {
			bloom.resources.uGlow = Texture.EMPTY.source;
			bloom.resources.uGlowSampler = Texture.EMPTY.source.style;
			if (second !== undefined) TexturePool.returnTexture(second);
			TexturePool.returnTexture(first);
		}
	};
	container.filters = [
		bloom,
	];
	return {
		updateFx: ({ width, height, board, enabled }) =>
			Effect.sync(() => {
				if (closed) return;
				bloom.enabled = enabled;
				if (!enabled) return;
				container.getGlobalTransform(inverse, false).invert();
				// A viewport capture has a stable screen origin, including while the camera pans/zooms.
				const corners = [
					inverse.apply({
						x: -1,
						y: -1,
					}),
					inverse.apply({
						x: width + 1,
						y: -1,
					}),
					inverse.apply({
						x: -1,
						y: height + 1,
					}),
					inverse.apply({
						x: width + 1,
						y: height + 1,
					}),
				];
				area.x = Math.min(...corners.map((point) => point.x));
				area.y = Math.min(...corners.map((point) => point.y));
				area.width = Math.max(...corners.map((point) => point.x)) - area.x;
				area.height = Math.max(...corners.map((point) => point.y)) - area.y;
				container.filterArea = area;
				extractionUniforms.uniforms.uBoardX.set([
					inverse.a / board.width,
					inverse.c / board.width,
					(inverse.tx - board.x) / board.width,
					0,
				]);
				extractionUniforms.uniforms.uBoardY.set([
					inverse.b / board.height,
					inverse.d / board.height,
					(inverse.ty - board.y) / board.height,
					0,
				]);
				extractionUniforms.uniforms.uFieldSize.set([
					atmosphereSource.width / 2,
					atmosphereSource.height,
				]);
			}),
		closeFx: Effect.sync(() => {
			if (closed) return;
			closed = true;
			container.filters = null;
			container.filterArea = undefined;
			bloom.destroy();
			extraction.destroy();
			horizontal.resources.blurUniforms.buffer?.destroy();
			vertical.resources.blurUniforms.buffer?.destroy();
			horizontal.destroy();
			vertical.destroy();
			extractionUniforms.buffer?.destroy();
			combineUniforms.buffer?.destroy();
		}),
	} satisfies createAtmosphereBloomFx.Owner;
});
