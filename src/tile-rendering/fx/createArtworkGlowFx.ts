import { Effect } from "effect";
import {
	Mesh,
	MeshGeometry,
	Shader,
	Texture,
	UniformGroup,
	type RenderLayer,
	type Sprite,
} from "pixi.js";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace createArtworkGlowFx {
	export interface Input {
		readonly glow?: NonNullable<MaterialSchema.Type["glow"]>;
		readonly texture?: Texture;
		readonly bloom?: Texture;
		readonly size: number;
		readonly maxBrightness: number;
	}

	export interface Owner {
		readonly updateFx: (input: Input) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const vertex = `
in vec2 aPosition;in vec2 aUV;out vec2 vUV;out vec4 vColor;
uniform mat3 uProjectionMatrix;uniform mat3 uWorldTransformMatrix;uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha;uniform vec4 uColor;
void main(){gl_Position=vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.0)).xy,0.0,1.0);vUV=aUV;vColor=uWorldColorAlpha*uColor;}`;
const fragment = `
in vec2 vUV;in vec4 vColor;out vec4 finalColor;
uniform sampler2D uTexture;uniform sampler2D uBloom;uniform vec4 uEmission;uniform vec2 uBloomSettings;
void main(){
  vec2 uv=vUV*(1.0+2.0*uBloomSettings.y)-uBloomSettings.y;
  vec3 energy=vec3(0.0);
  if(all(greaterThanEqual(uv,vec2(0.0)))&&all(lessThanEqual(uv,vec2(1.0)))){
    vec4 sampleColor=texture(uTexture,uv);
    energy=pow(sampleColor.rgb/max(sampleColor.a,.00001),vec3(2.2))*sampleColor.a;
  }
  energy=(energy+texture(uBloom,vUV).rgb*uBloomSettings.x)*uEmission.rgb;
  vec3 color=pow(uEmission.a*(1.0-exp(-energy/max(uEmission.a,.00001))),vec3(1.0/2.2));
  finalColor=vec4(color,max(color.r,max(color.g,color.b)))*vColor;
}`;
const wgsl = `
struct GlobalUniforms{uProjectionMatrix:mat3x3<f32>,uWorldTransformMatrix:mat3x3<f32>,uWorldColorAlpha:vec4<f32>,uResolution:vec2<f32>,};
struct LocalUniforms{uTransformMatrix:mat3x3<f32>,uColor:vec4<f32>,uRound:f32,};
struct GlowUniforms{uEmission:vec4<f32>,uBloomSettings:vec2<f32>,};
@group(0) @binding(0) var<uniform> globalUniforms:GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms:LocalUniforms;
@group(2) @binding(0) var<uniform> glowUniforms:GlowUniforms;
@group(2) @binding(1) var uTexture:texture_2d<f32>;
@group(2) @binding(2) var uSampler:sampler;
@group(2) @binding(3) var uBloom:texture_2d<f32>;
struct VertexOutput{@builtin(position) position:vec4<f32>,@location(0) uv:vec2<f32>,@location(1) color:vec4<f32>,};
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>,@location(1) aUV:vec2<f32>)->VertexOutput{
  let point=globalUniforms.uProjectionMatrix*globalUniforms.uWorldTransformMatrix*localUniforms.uTransformMatrix*vec3<f32>(aPosition,1.0);
  return VertexOutput(vec4<f32>(point.xy,0.0,1.0),aUV,globalUniforms.uWorldColorAlpha*localUniforms.uColor);
}
@fragment fn mainFragment(@location(0) uv:vec2<f32>,@location(1) tint:vec4<f32>)->@location(0) vec4<f32>{
  let mapUv=uv*(1.0+2.0*glowUniforms.uBloomSettings.y)-glowUniforms.uBloomSettings.y;
  let sampleColor=textureSample(uTexture,uSampler,mapUv);
  let inside=all(mapUv>=vec2<f32>(0.0))&&all(mapUv<=vec2<f32>(1.0));
  let direct=select(vec3<f32>(0.0),pow(sampleColor.rgb/max(sampleColor.a,.00001),vec3<f32>(2.2))*sampleColor.a,inside);
  let energy=(direct+textureSample(uBloom,uSampler,uv).rgb*glowUniforms.uBloomSettings.x)*glowUniforms.uEmission.rgb;
  let ceiling=glowUniforms.uEmission.a;
  let color=pow(ceiling*(vec3<f32>(1.0)-exp(-energy/max(ceiling,.00001))),vec3<f32>(1.0/2.2));
  return vec4<f32>(color,max(color.r,max(color.g,color.b)))*tint;
}`;

/** One optical layer follows its physical face, but renders above the lit world without its masks. */
export const createArtworkGlowFx = Effect.fn("createArtworkGlowFx")(function* (
	sprite: Sprite,
	layer?: RenderLayer,
) {
	const geometry = new MeshGeometry({
		positions: new Float32Array(8),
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
	});
	const uniforms = new UniformGroup({
		uEmission: {
			value: new Float32Array(4),
			type: "vec4<f32>",
		},
		uBloomSettings: {
			value: new Float32Array(2),
			type: "vec2<f32>",
		},
	});
	const shader = Shader.from({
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
			glowUniforms: uniforms,
			uTexture: Texture.EMPTY.source,
			uSampler: Texture.EMPTY.source.style,
			uBloom: Texture.EMPTY.source,
		},
	});
	const mesh = new Mesh({
		geometry,
		shader,
		eventMode: "none",
		blendMode: "screen",
		label: "MaterialGlow",
	});
	mesh.visible = false;
	sprite.parent?.addChild(mesh);
	layer?.attach(mesh);
	let previousTexture: Texture | undefined;
	let previousAnchorX = Number.NaN,
		previousAnchorY = Number.NaN,
		previousPadding = Number.NaN;
	return {
		updateFx: (input: createArtworkGlowFx.Input) =>
			Effect.sync(() => {
				const glow = input.glow;
				mesh.visible =
					sprite.visible &&
					input.texture !== undefined &&
					glow !== undefined &&
					glow.intensity > 0;
				if (!mesh.visible || glow === undefined || input.texture === undefined) {
					shader.resources.uTexture = shader.resources.uBloom = Texture.EMPTY.source;
					return;
				}
				const padding =
					input.bloom === undefined ? 0 : Math.ceil(128 * glow.bloom.radius) / 128;
				if (
					previousTexture !== sprite.texture ||
					previousAnchorX !== sprite.anchor.x ||
					previousAnchorY !== sprite.anchor.y ||
					previousPadding !== padding
				) {
					previousTexture = sprite.texture;
					previousAnchorX = sprite.anchor.x;
					previousAnchorY = sprite.anchor.y;
					previousPadding = padding;
					const { width, height } = sprite.texture.orig;
					const x = -(sprite.anchor.x + padding) * width,
						y = -(sprite.anchor.y + padding) * height;
					const right = x + width * (1 + 2 * padding),
						bottom = y + height * (1 + 2 * padding);
					geometry.positions = new Float32Array([
						x,
						y,
						right,
						y,
						right,
						bottom,
						x,
						bottom,
					]);
				}
				sprite.updateLocalTransform();
				mesh.setFromMatrix(sprite.localTransform);
				// Offset uses the full cell in the face's parent, never the scaled artwork width.
				mesh.x += (input.size * glow.offset.x) / 100;
				mesh.y += (input.size * glow.offset.y) / 100;
				mesh.alpha = sprite.alpha;
				shader.resources.uTexture = input.texture.source;
				shader.resources.uSampler = input.texture.source.style;
				shader.resources.uBloom = (input.bloom ?? Texture.EMPTY).source;
				const radiance = readLightRadianceFn({
					color: Number.parseInt(glow.color.slice(1), 16),
					intensity: glow.intensity,
				});
				uniforms.uniforms.uEmission.set([
					radiance.red,
					radiance.green,
					radiance.blue,
					input.maxBrightness ** 2.2,
				]);
				uniforms.uniforms.uBloomSettings.set([
					input.bloom === undefined ? 0 : glow.bloom.intensity,
					padding,
				]);
			}),
		closeFx: Effect.sync(() => mesh.destroy()).pipe(
			Effect.ensuring(Effect.sync(() => shader.destroy())),
			Effect.ensuring(Effect.sync(() => uniforms.buffer?.destroy())),
			Effect.ensuring(Effect.sync(() => geometry.destroy(true))),
		),
	} satisfies createArtworkGlowFx.Owner;
});
