import { Effect } from "effect";
import { Texture } from "pixi.js";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import { createArtworkBloomFx } from "~/tile-rendering/fx/createArtworkBloomFx";
import {
	Buffer,
	BufferUsage,
	Mesh,
	MeshGeometry,
	Shader,
	UniformGroup,
	type Sprite,
} from "pixi.js";
import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import { readDisplayLightFn } from "~/lighting/fn/readDisplayLightFn";
import { createArtworkMaterialShaderFx } from "~/tile-rendering/fx/createArtworkMaterialShaderFx";

export namespace createArtworkLightingFx {
	export interface Owner {
		readonly updateFx: (input: {
			readonly ambient: Light;
			readonly local: LightRadiance;
			readonly maxBrightness: number;
			readonly saturation: number;
			readonly material?: MaterialSchema.Type;
			readonly emissive?: Texture;
			readonly bloom?: Texture;
			readonly surface?: Omit<
				createArtworkMaterialShaderFx.Input,
				"texture" | "ambient" | "maxBrightness"
			>;
		}) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const vertex = `
in vec2 aPosition; in vec2 aUV; in vec2 aMaterialUV; out vec2 vUV; out vec2 vMaterialUV; out vec4 vColor;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha; uniform vec4 uColor;
void main() {
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition,1.0)).xy,0.0,1.0);
  vUV = aUV; vMaterialUV = aMaterialUV; vColor = uWorldColorAlpha * uColor;
}`;
const fragment = `
in vec2 vUV; in vec2 vMaterialUV; in vec4 vColor; out vec4 finalColor;
uniform sampler2D uTexture; uniform sampler2D uEmissive; uniform vec4 uEnergy; uniform vec4 uEmission; uniform float uSaturation;
void main() {
  vec4 picture = texture(uTexture,vUV);
  vec3 albedo = pow(picture.rgb / max(picture.a,0.00001),vec3(2.2));
  vec3 lit = albedo * uEnergy.rgb;
  float gray = dot(lit,vec3(0.2126,0.7152,0.0722));
  vec3 graded = max(vec3(0.0),mix(vec3(gray),lit,uSaturation));
  if (uEmission.a > 0.0) {
    vec4 emissionMap = texture(uEmissive,vMaterialUV);
    graded += pow(emissionMap.rgb/max(emissionMap.a,.00001),vec3(2.2))*emissionMap.a*uEmission.rgb;
  }
  float peak = max(graded.r,max(graded.g,graded.b));
  float gain = peak > uEnergy.w ? uEnergy.w / peak : 1.0;
  finalColor = vec4(pow(graded*gain,vec3(1.0/2.2))*picture.a,picture.a) * vColor;
}`;
const wgsl = `
struct GlobalUniforms { uProjectionMatrix:mat3x3<f32>, uWorldTransformMatrix:mat3x3<f32>, uWorldColorAlpha:vec4<f32>, uResolution:vec2<f32>, };
struct LocalUniforms { uTransformMatrix:mat3x3<f32>, uColor:vec4<f32>, uRound:f32, };
struct MaterialUniforms { uEnergy:vec4<f32>, uEmission:vec4<f32>, uSaturation:f32, };
@group(0) @binding(0) var<uniform> globalUniforms:GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms:LocalUniforms;
@group(2) @binding(0) var<uniform> materialUniforms:MaterialUniforms;
@group(2) @binding(1) var uTexture:texture_2d<f32>;
@group(2) @binding(2) var uSampler:sampler;
@group(2) @binding(3) var uEmissive:texture_2d<f32>;
struct VertexOutput { @builtin(position) position:vec4<f32>, @location(0) uv:vec2<f32>, @location(1) color:vec4<f32>, @location(2) materialUv:vec2<f32>, };
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>,@location(1) aUV:vec2<f32>,@location(2) aMaterialUV:vec2<f32>) -> VertexOutput {
  let p = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix * vec3<f32>(aPosition,1.0);
  return VertexOutput(vec4<f32>(p.xy,0.0,1.0),aUV,globalUniforms.uWorldColorAlpha*localUniforms.uColor,aMaterialUV);
}
@fragment fn mainFragment(@location(0) uv:vec2<f32>,@location(1) color:vec4<f32>,@location(2) materialUv:vec2<f32>) -> @location(0) vec4<f32> {
  let picture = textureSample(uTexture,uSampler,uv);
  let albedo = pow(picture.rgb/max(picture.a,0.00001),vec3<f32>(2.2));
  let lit = albedo*materialUniforms.uEnergy.rgb;
  let gray = dot(lit,vec3<f32>(0.2126,0.7152,0.0722));
  var graded = max(vec3<f32>(0.0),mix(vec3<f32>(gray),lit,materialUniforms.uSaturation));
  if (materialUniforms.uEmission.a > 0.0) {
    let emissionMap = textureSample(uEmissive,uSampler,materialUv);
    graded += pow(emissionMap.rgb/max(emissionMap.a,.00001),vec3<f32>(2.2))*emissionMap.a*materialUniforms.uEmission.rgb;
  }
  let peak = max(graded.r,max(graded.g,graded.b));
  var gain = 1.0;
  if (peak > materialUniforms.uEnergy.w) { gain = materialUniforms.uEnergy.w/peak; }
  return vec4<f32>(pow(graded*gain,vec3<f32>(1.0/2.2))*picture.a,picture.a)*color;
}`;

/** One native material draw replaces the Sprite; it borrows that exact artwork and adds no filter or render texture. */
export const createArtworkLightingFx = Effect.fn("createArtworkLightingFx")(function* (
	sprite: Sprite,
) {
	const geometry = new MeshGeometry({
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
	});
	geometry.addAttribute("aMaterialUV", {
		buffer: new Buffer({
			data: new Float32Array(8),
			usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
		}),
		format: "float32x2",
		stride: 8,
		offset: 0,
	});

	const uniforms = new UniformGroup({
		uEnergy: {
			value: new Float32Array(4),
			type: "vec4<f32>",
		},
		uEmission: {
			value: new Float32Array(4),
			type: "vec4<f32>",
		},
		uSaturation: {
			value: 1,
			type: "f32",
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
			materialUniforms: uniforms,
			uTexture: sprite.texture.source,
			uEmissive: Texture.WHITE.source,
			uSampler: sprite.texture.source.style,
		},
	});
	const mesh = new Mesh({
		geometry,
		shader,
		eventMode: "none",
		label: "ArtworkLighting",
	});
	const parent = sprite.parent;
	if (parent !== null) parent.addChildAt(mesh, parent.getChildIndex(sprite) + 1);
	mesh.visible = false;
	let closed = false;
	let normalShader: createArtworkMaterialShaderFx.Owner | undefined;
	let bloomOwner: createArtworkBloomFx.Owner | undefined;
	let previousTexture: typeof sprite.texture | undefined;
	let previousAnchorX = Number.NaN,
		previousAnchorY = Number.NaN;
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			if (!sprite.destroyed) sprite.renderable = true;
			mesh.destroy();
		}).pipe(
			Effect.ensuring(Effect.suspend(() => normalShader?.closeFx ?? Effect.void)),
			Effect.ensuring(Effect.suspend(() => bloomOwner?.closeFx ?? Effect.void)),
			Effect.ensuring(Effect.sync(() => shader.destroy())),
			Effect.ensuring(Effect.sync(() => uniforms.buffer?.destroy())),
			Effect.ensuring(Effect.sync(() => geometry.destroy(true))),
			Effect.exit,
		),
	);
	const closeFx = closeExitFx.pipe(
		Effect.flatMap((exit) => exit),
		Effect.uninterruptible,
	);
	return {
		updateFx: Effect.fnUntraced(function* ({
			ambient,
			local,
			maxBrightness,
			saturation,
			surface,
			material,
			emissive,
			bloom,
		}) {
			if (closed || mesh.destroyed || sprite.destroyed) return;
			sprite.renderable = false;
			const texture = sprite.texture;
			shader.resources.uTexture = texture.source;
			shader.resources.uSampler = texture.source.style;
			shader.resources.uEmissive = (emissive ?? Texture.WHITE).source;
			if (bloomOwner === undefined && bloom !== undefined)
				bloomOwner = yield* createArtworkBloomFx(sprite);
			if (bloomOwner !== undefined)
				yield* bloomOwner.updateFx({
					material:
						surface?.settings.view === "lit" || surface === undefined
							? material
							: undefined,
					texture: bloom,
					maxBrightness,
				});
			const { orig, trim, uvs } = texture;
			if (
				texture !== previousTexture ||
				sprite.anchor.x !== previousAnchorX ||
				sprite.anchor.y !== previousAnchorY
			) {
				previousTexture = texture;
				previousAnchorX = sprite.anchor.x;
				previousAnchorY = sprite.anchor.y;
				const x = (trim?.x ?? 0) - sprite.anchor.x * orig.width;
				const y = (trim?.y ?? 0) - sprite.anchor.y * orig.height;
				const width = trim?.width ?? orig.width,
					height = trim?.height ?? orig.height;
				geometry.positions = new Float32Array([
					x,
					y,
					x + width,
					y,
					x + width,
					y + height,
					x,
					y + height,
				]);
				geometry.uvs = new Float32Array([
					uvs.x0,
					uvs.y0,
					uvs.x1,
					uvs.y1,
					uvs.x2,
					uvs.y2,
					uvs.x3,
					uvs.y3,
				]);
				{
					const left = (trim?.x ?? 0) / orig.width,
						top = (trim?.y ?? 0) / orig.height;
					const right = left + (trim?.width ?? orig.width) / orig.width;
					const bottom = top + (trim?.height ?? orig.height) / orig.height;
					geometry.getBuffer("aMaterialUV").data = new Float32Array([
						left,
						top,
						right,
						top,
						right,
						bottom,
						left,
						bottom,
					]);
				}
			}
			sprite.updateLocalTransform();
			mesh.setFromMatrix(sprite.localTransform);
			mesh.visible = sprite.visible;
			mesh.alpha = sprite.alpha;
			if (surface !== undefined) {
				if (normalShader === undefined) {
					normalShader = yield* createArtworkMaterialShaderFx();
				}
				mesh.shader = normalShader.shader;
				yield* normalShader.updateFx({
					...surface,
					texture,
					ambient,
					maxBrightness,
				});
				return;
			}
			const light = readDisplayLightFn({
				ambient,
				unshadowed: local,
				maxBrightness,
			});
			mesh.shader = shader;
			const emission = material?.emissive;
			const radiance = readLightRadianceFn({
				color: emission === undefined ? 0 : Number.parseInt(emission.color.slice(1), 16),
				intensity: emission?.intensity ?? 0,
			});
			uniforms.uniforms.uEmission.set([
				radiance.red,
				radiance.green,
				radiance.blue,
				emission?.intensity ?? 0,
			]);
			uniforms.uniforms.uSaturation = saturation;
			uniforms.uniforms.uEnergy.set([
				light.red,
				light.green,
				light.blue,
				maxBrightness ** 2.2,
			]);
		}),
		closeFx,
	} satisfies createArtworkLightingFx.Owner;
});
