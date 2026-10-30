import { Effect } from "effect";
import { Mesh, MeshGeometry, Shader, Texture, UniformGroup, type Sprite } from "pixi.js";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace createArtworkBloomFx {
	export interface Input {
		readonly material?: MaterialSchema.Type;
		readonly texture?: Texture;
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
uniform sampler2D uTexture;uniform vec4 uEmission;
void main(){
  vec3 energy=texture(uTexture,vUV).rgb*uEmission.rgb;
  vec3 color=pow(uEmission.a*(1.0-exp(-energy/max(uEmission.a,.00001))),vec3(1.0/2.2));
  float alpha=max(color.r,max(color.g,color.b));
  finalColor=vec4(color,alpha)*vColor;
}`;
const wgsl = `
struct GlobalUniforms{uProjectionMatrix:mat3x3<f32>,uWorldTransformMatrix:mat3x3<f32>,uWorldColorAlpha:vec4<f32>,uResolution:vec2<f32>,};
struct LocalUniforms{uTransformMatrix:mat3x3<f32>,uColor:vec4<f32>,uRound:f32,};
struct BloomUniforms{uEmission:vec4<f32>,};
@group(0) @binding(0) var<uniform> globalUniforms:GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms:LocalUniforms;
@group(2) @binding(0) var<uniform> bloomUniforms:BloomUniforms;
@group(2) @binding(1) var uTexture:texture_2d<f32>;
@group(2) @binding(2) var uSampler:sampler;
struct VertexOutput{@builtin(position) position:vec4<f32>,@location(0) uv:vec2<f32>,@location(1) color:vec4<f32>,};
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>,@location(1) aUV:vec2<f32>)->VertexOutput{
  let point=globalUniforms.uProjectionMatrix*globalUniforms.uWorldTransformMatrix*localUniforms.uTransformMatrix*vec3<f32>(aPosition,1.0);
  return VertexOutput(vec4<f32>(point.xy,0.0,1.0),aUV,globalUniforms.uWorldColorAlpha*localUniforms.uColor);
}
@fragment fn mainFragment(@location(0) uv:vec2<f32>,@location(1) tint:vec4<f32>)->@location(0) vec4<f32>{
  let energy=textureSample(uTexture,uSampler,uv).rgb*bloomUniforms.uEmission.rgb;
  let ceiling=bloomUniforms.uEmission.a;
  let color=pow(ceiling*(vec3<f32>(1.0)-exp(-energy/max(ceiling,.00001))),vec3<f32>(1.0/2.2));
  return vec4<f32>(color,max(color.r,max(color.g,color.b)))*tint;
}`;

/** One face borrows a cached convolution; no frame owns a blur pass or temporary target. */
export const createArtworkBloomFx = Effect.fn("createArtworkBloomFx")(function* (sprite: Sprite) {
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
			bloomUniforms: uniforms,
			uTexture: sprite.texture.source,
			uSampler: sprite.texture.source.style,
		},
	});
	const mesh = new Mesh({
		geometry,
		shader,
		eventMode: "none",
		blendMode: "screen",
		label: "MaterialBloom",
	});
	mesh.visible = false;
	sprite.parent?.addChildAt(mesh, sprite.parent.getChildIndex(sprite) + 2);
	let previousTexture: Texture | undefined;
	let previousAnchorX = Number.NaN,
		previousAnchorY = Number.NaN,
		previousRadius = Number.NaN;
	return {
		updateFx: (input: createArtworkBloomFx.Input) =>
			Effect.sync(() => {
				const emission = input.material?.emissive;
				mesh.visible =
					sprite.visible &&
					input.texture !== undefined &&
					emission !== undefined &&
					emission.intensity > 0 &&
					emission.bloom.intensity > 0 &&
					emission.bloom.radius > 0;
				if (!mesh.visible || emission === undefined || input.texture === undefined) {
					shader.resources.uTexture = Texture.EMPTY.source;
					shader.resources.uSampler = Texture.EMPTY.source.style;
					return;
				}
				const { width, height } = sprite.texture.orig;
				if (
					previousTexture !== sprite.texture ||
					previousAnchorX !== sprite.anchor.x ||
					previousAnchorY !== sprite.anchor.y ||
					previousRadius !== emission.bloom.radius
				) {
					previousTexture = sprite.texture;
					previousAnchorX = sprite.anchor.x;
					previousAnchorY = sprite.anchor.y;
					previousRadius = emission.bloom.radius;
					// Match the convolution's rounded padding in original-image coordinates, never atlas trim.
					const padding = Math.ceil(128 * emission.bloom.radius) / 128;
					const x = -(sprite.anchor.x + padding) * width,
						y = -(sprite.anchor.y + padding) * height;
					geometry.positions = new Float32Array([
						x,
						y,
						x + width * (1 + 2 * padding),
						y,
						x + width * (1 + 2 * padding),
						y + height * (1 + 2 * padding),
						x,
						y + height * (1 + 2 * padding),
					]);
				}
				sprite.updateLocalTransform();
				mesh.setFromMatrix(sprite.localTransform);
				mesh.alpha = sprite.alpha;
				shader.resources.uTexture = input.texture.source;
				shader.resources.uSampler = input.texture.source.style;
				const radiance = readLightRadianceFn({
					color: Number.parseInt(emission.color.slice(1), 16),
					intensity: emission.intensity * emission.bloom.intensity,
				});
				uniforms.uniforms.uEmission.set([
					radiance.red,
					radiance.green,
					radiance.blue,
					input.maxBrightness ** 2.2,
				]);
			}),
		closeFx: Effect.sync(() => mesh.destroy()).pipe(
			Effect.ensuring(Effect.sync(() => shader.destroy())),
			Effect.ensuring(Effect.sync(() => uniforms.buffer?.destroy())),
			Effect.ensuring(Effect.sync(() => geometry.destroy(true))),
		),
	} satisfies createArtworkBloomFx.Owner;
});
