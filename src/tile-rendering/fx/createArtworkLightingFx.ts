import { Effect } from "effect";
import { Mesh, MeshGeometry, Shader, UniformGroup, type Sprite } from "pixi.js";
import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";

export namespace createArtworkLightingFx {
	export interface Owner {
		readonly updateFx: (input: {
			readonly ambient: Light;
			readonly local: LightRadiance;
			readonly maxBrightness: number;
		}) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const vertex = `
in vec2 aPosition; in vec2 aUV; out vec2 vUV; out vec4 vColor;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha; uniform vec4 uColor;
void main() {
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition,1.0)).xy,0.0,1.0);
  vUV = aUV; vColor = uWorldColorAlpha * uColor;
}`;
const fragment = `
in vec2 vUV; in vec4 vColor; out vec4 finalColor;
uniform sampler2D uTexture; uniform vec4 uEnergy;
void main() {
  vec4 picture = texture(uTexture,vUV);
  vec3 albedo = pow(picture.rgb / max(picture.a,0.00001),vec3(2.2));
  vec3 lit = albedo * uEnergy.rgb;
  float peak = max(lit.r,max(lit.g,lit.b));
  float knee = uEnergy.w * 0.7; float shoulder = uEnergy.w - knee;
  float gain = peak <= knee ? 1.0 : (knee + shoulder*(peak-knee)/max(0.00001,shoulder+peak-knee))/peak;
  finalColor = vec4(pow(lit*gain,vec3(1.0/2.2))*picture.a,picture.a) * vColor;
}`;
const wgsl = `
struct GlobalUniforms { uProjectionMatrix:mat3x3<f32>, uWorldTransformMatrix:mat3x3<f32>, uWorldColorAlpha:vec4<f32>, uResolution:vec2<f32>, };
struct LocalUniforms { uTransformMatrix:mat3x3<f32>, uColor:vec4<f32>, uRound:f32, };
struct MaterialUniforms { uEnergy:vec4<f32>, };
@group(0) @binding(0) var<uniform> globalUniforms:GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms:LocalUniforms;
@group(2) @binding(0) var<uniform> materialUniforms:MaterialUniforms;
@group(2) @binding(1) var uTexture:texture_2d<f32>;
@group(2) @binding(2) var uSampler:sampler;
struct VertexOutput { @builtin(position) position:vec4<f32>, @location(0) uv:vec2<f32>, @location(1) color:vec4<f32>, };
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>,@location(1) aUV:vec2<f32>) -> VertexOutput {
  let p = globalUniforms.uProjectionMatrix * globalUniforms.uWorldTransformMatrix * localUniforms.uTransformMatrix * vec3<f32>(aPosition,1.0);
  return VertexOutput(vec4<f32>(p.xy,0.0,1.0),aUV,globalUniforms.uWorldColorAlpha*localUniforms.uColor);
}
@fragment fn mainFragment(@location(0) uv:vec2<f32>,@location(1) color:vec4<f32>) -> @location(0) vec4<f32> {
  let picture = textureSample(uTexture,uSampler,uv);
  let albedo = pow(picture.rgb/max(picture.a,0.00001),vec3<f32>(2.2));
  let lit = albedo*materialUniforms.uEnergy.rgb;
  let peak = max(lit.r,max(lit.g,lit.b));
  let knee = materialUniforms.uEnergy.w*0.7; let shoulder = materialUniforms.uEnergy.w-knee;
  var gain = 1.0;
  if (peak > knee) { gain = (knee+shoulder*(peak-knee)/max(0.00001,shoulder+peak-knee))/peak; }
  return vec4<f32>(pow(lit*gain,vec3<f32>(1.0/2.2))*picture.a,picture.a)*color;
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
	const uniforms = new UniformGroup({
		uEnergy: {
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
			materialUniforms: uniforms,
			uTexture: sprite.texture.source,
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
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			if (!sprite.destroyed) sprite.renderable = true;
			mesh.destroy();
		}).pipe(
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
		updateFx: Effect.fnUntraced(function* ({ ambient, local, maxBrightness }) {
			if (closed || mesh.destroyed || sprite.destroyed) return;
			sprite.renderable = false;
			const texture = sprite.texture;
			shader.resources.uTexture = texture.source;
			shader.resources.uSampler = texture.source.style;
			const { orig, trim, uvs } = texture;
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
			sprite.updateLocalTransform();
			mesh.setFromMatrix(sprite.localTransform);
			mesh.visible = sprite.visible;
			mesh.alpha = sprite.alpha;
			uniforms.uniforms.uEnergy.set([
				(((ambient.color >> 16) & 255) / 255) * ambient.intensity + local.red,
				(((ambient.color >> 8) & 255) / 255) * ambient.intensity + local.green,
				((ambient.color & 255) / 255) * ambient.intensity + local.blue,
				maxBrightness ** 2.2,
			]);
		}),
		closeFx,
	} satisfies createArtworkLightingFx.Owner;
});
