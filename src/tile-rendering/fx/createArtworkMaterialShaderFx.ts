import { Effect } from "effect";
import { Shader, Texture, UniformGroup } from "pixi.js";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { Light } from "~/lighting/type/Light";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";

export namespace createArtworkMaterialShaderFx {
	export interface Owner {
		readonly shader: Shader;
		readonly updateFx: (input: Input) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
	export interface Input {
		readonly texture: Texture;
		readonly normal: Texture;
		readonly surface: Texture;
		readonly lights: createArtworkLightSourcesFx.Frame;
		readonly settings: ArtworkSurfaceLighting;
		readonly material: MaterialSchema.Type;
		readonly ambient: Light;
		readonly emissive?: Texture;
		readonly maxBrightness: number;
		readonly ambientSaturation: number;
		readonly owner: number;
		/** Full original image origin and axes in Board cells, independent of atlas trimming. */
		readonly origin: readonly [
			number,
			number,
		];
		readonly axisX: readonly [
			number,
			number,
		];
		readonly axisY: readonly [
			number,
			number,
		];
	}
}

const vertex = `#version 300 es
in vec2 aPosition; in vec2 aUV; in vec2 aMaterialUV;
out vec2 vUV; out vec2 vMaterialUV; out vec4 vColor;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha; uniform vec4 uColor;
void main() {
  gl_Position = vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.0)).xy,0.0,1.0);
  vUV=aUV; vMaterialUV=aMaterialUV; vColor=uWorldColorAlpha*uColor;
}`;

// GGX/Smith/Schlick in the engine's relative light units (Lambert 1 instead of 1/pi).
// Atmosphere is an isotropic fill, not a reflected environment. Normal influence blends
// flat and mapped responses of the SAME surface, so reducing relief does not erase metal.
// Reserve ambient before albedo: dark texels must not grant lamps a larger exposure
// budget than the white Board. Specular stays separate from the diffuse albedo product.
const fragment = `#version 300 es
precision highp float; precision highp int;
in vec2 vUV; in vec2 vMaterialUV; in vec4 vColor; out vec4 finalColor;
uniform sampler2D uTexture; uniform sampler2D uNormal; uniform sampler2D uSurface;
uniform highp usampler2D uLights;
uniform sampler2D uEmissive;
uniform vec4 uAmbient; uniform vec4 uEmission; uniform vec4 uMeta; uniform vec4 uNormalParams;
uniform vec4 uFactors; uniform vec4 uPoseX; uniform vec4 uPoseY;
const vec3 weights=vec3(0.2126,0.7152,0.0722);
const vec3 front=vec3(0.0,0.0,1.0);
vec4 sourceData(int index,int part) { return uintBitsToFloat(texelFetch(uLights,ivec2((index%64)*3+part,index/64),0)); }
vec3 reflection(vec3 n,vec3 l,vec3 h,vec3 f,float a2) {
  float nl=max(dot(n,l),0.0),nv=max(n.z,0.0001),nh=max(dot(n,h),0.0);
  float denominator=max(nh*nh*(a2-1.0)+1.0,0.000001);
  float distribution=a2/(denominator*denominator);
  float visibility=.5/max(nl*sqrt(nv*nv*(1.0-a2)+a2)+nv*sqrt(nl*nl*(1.0-a2)+a2),0.00001);
  return f*distribution*visibility*nl;
}
void main() {
  vec4 picture=texture(uTexture,vUV);
  vec4 sampleNormal=texture(uNormal,vMaterialUV);
  vec3 rms=clamp(texture(uSurface,vMaterialUV).rgb*uFactors.rgb,0.0,1.0);
  if(picture.a<0.00001) { finalColor=vec4(0.0); return; }
  float view=uNormalParams.z;
  if(view==2.0) { finalColor=picture*vColor; return; }
  if(view>=4.0) {
    float scalar=view==4.0?rms.r:view==5.0?rms.g:rms.b;
    finalColor=vec4(vec3(scalar)*picture.a,picture.a)*vColor; return;
  }
  vec3 decoded=sampleNormal.rgb/max(sampleNormal.a,0.00001)*2.0-1.0;
  vec3 normal=front;
  if(sampleNormal.a>0.01 && dot(decoded,decoded)>0.001) {
    vec3 blended=mix(front,decoded,uNormalParams.x);
    if(dot(blended,blended)>0.001) normal=normalize(blended);
  }
  if(view==1.0) { finalColor=vec4((normal*.5+.5)*picture.a,picture.a)*vColor; return; }
  vec3 albedo=view==3.0?vec3(.34):pow(picture.rgb/picture.a,vec3(2.2));
  float influence=uNormalParams.y,roughness=max(.045,rms.r),a2=pow(roughness,4.0);
  vec2 point=uPoseX.xy+vMaterialUV.x*uPoseX.zw+vMaterialUV.y*uPoseY.xy;
  vec2 tangent=normalize(uPoseX.zw),bitangent=normalize(uPoseY.xy);
  vec3 diffuseLight=vec3(0.0),specularLight=vec3(0.0);
  float energy=dot(uAmbient.rgb,weights),gradedEnergy=energy*uMeta.x;
  for(int index=0;index<int(uMeta.y);index++) {
    vec4 position=sourceData(index,0);vec2 delta=position.xy-point;
    float distanceSquared=dot(delta,delta);
    if(distanceSquared>=position.z*position.z) continue;
    float fraction=distanceSquared/(position.z*position.z),window=1.0-fraction*fraction;
    float falloff=window*window/(1.0+distanceSquared);
    vec3 direction=normalize(vec3(dot(delta,tangent),-dot(delta,bitangent),uMeta.w));
    bool isEmitter=position.w==uMeta.z;
    float incidence=isEmitter?1.0:mix(max(direction.z,0.0),max(dot(normal,direction),0.0),influence);
    vec4 physical=sourceData(index,1);float weight=dot(physical.rgb,weights)*falloff*incidence;
    energy+=weight;gradedEnergy+=weight*physical.a;
    if(isEmitter) continue;
    vec3 halfway=normalize(direction+front);
    float schlick=pow(1.0-max(halfway.z,0.0),5.0);
    float dielectric=rms.b*(.04+.96*schlick);
    vec3 fresnel=mix(vec3(dielectric),albedo+(1.0-albedo)*schlick,rms.g);
    vec3 specular=reflection(front,direction,halfway,fresnel,a2);
    if(influence>0.0) specular=mix(specular,reflection(normal,direction,halfway,fresnel,a2),influence);
    float diffuse=(1.0-rms.g)*(1.0-dielectric)*incidence;
    diffuseLight+=sourceData(index,2).rgb*diffuse*falloff;
    specularLight+=physical.rgb*specular*falloff;
  }
  float saturation=energy>0.0?gradedEnergy/energy:uMeta.x;
  vec3 ambient=uAmbient.rgb;
  float ambientPeak=max(ambient.r,max(ambient.g,ambient.b));
  if(ambientPeak>uAmbient.a) ambient*=uAmbient.a/ambientPeak;
  vec3 local=diffuseLight+specularLight;
  float budget=max(0.0,uAmbient.a-max(ambient.r,max(ambient.g,ambient.b)));
  float peak=max(local.r,max(local.g,local.b)),knee=budget*.7,shoulder=budget-knee;
  float gain=budget>0.0?1.0:0.0;
  if(budget>0.0 && peak>knee) gain=(knee+shoulder*(peak-knee)/(shoulder+peak-knee))/peak;
  vec3 lit=albedo*(ambient+diffuseLight*gain)+specularLight*gain;
  vec3 graded=max(vec3(0.0),mix(vec3(dot(lit,weights)),lit,saturation));
  if(uEmission.a>0.0) {
    vec4 emissionMap=textureLod(uEmissive,vMaterialUV,0.0);
    graded+=pow(emissionMap.rgb/max(emissionMap.a,.00001),vec3(2.2))*emissionMap.a*uEmission.rgb;
  }
  float gradedPeak=max(graded.r,max(graded.g,graded.b));
  if(gradedPeak>uAmbient.a) graded*=uAmbient.a/gradedPeak;
  finalColor=vec4(pow(graded,vec3(1.0/2.2))*picture.a,picture.a)*vColor;
}`;
const wgsl = `
struct GlobalUniforms { uProjectionMatrix:mat3x3<f32>,uWorldTransformMatrix:mat3x3<f32>,uWorldColorAlpha:vec4<f32>,uResolution:vec2<f32>, };
struct LocalUniforms { uTransformMatrix:mat3x3<f32>,uColor:vec4<f32>,uRound:f32, };
struct SurfaceUniforms { uAmbient:vec4<f32>,uEmission:vec4<f32>,uMeta:vec4<f32>,uNormalParams:vec4<f32>,uFactors:vec4<f32>,uPoseX:vec4<f32>,uPoseY:vec4<f32>, };
@group(0) @binding(0) var<uniform> globalUniforms:GlobalUniforms;
@group(1) @binding(0) var<uniform> localUniforms:LocalUniforms;
@group(2) @binding(0) var<uniform> surfaceUniforms:SurfaceUniforms;
@group(2) @binding(1) var uTexture:texture_2d<f32>;
@group(2) @binding(2) var uSampler:sampler;
@group(2) @binding(3) var uNormal:texture_2d<f32>;
@group(2) @binding(4) var uLights:texture_2d<u32>;
@group(2) @binding(5) var uSurface:texture_2d<f32>;
@group(2) @binding(6) var uMapSampler:sampler;
@group(2) @binding(7) var uEmissive:texture_2d<f32>;
struct VertexOutput { @builtin(position) position:vec4<f32>,@location(0) uv:vec2<f32>,@location(1) materialUv:vec2<f32>,@location(2) color:vec4<f32>, };
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>,@location(1) aUV:vec2<f32>,@location(2) aMaterialUV:vec2<f32>) -> VertexOutput {
  let p=globalUniforms.uProjectionMatrix*globalUniforms.uWorldTransformMatrix*localUniforms.uTransformMatrix*vec3<f32>(aPosition,1.0);
  return VertexOutput(vec4<f32>(p.xy,0.0,1.0),aUV,aMaterialUV,globalUniforms.uWorldColorAlpha*localUniforms.uColor);
}
fn sourceData(index:i32,part:i32)->vec4<f32> { return bitcast<vec4<f32>>(textureLoad(uLights,vec2<i32>((index%64)*3+part,index/64),0)); }
fn reflection(n:vec3<f32>,l:vec3<f32>,h:vec3<f32>,f:vec3<f32>,a2:f32)->vec3<f32> {
  let nl=max(dot(n,l),0.0);let nv=max(n.z,0.0001);let nh=max(dot(n,h),0.0);
  let denominator=max(nh*nh*(a2-1.0)+1.0,0.000001);
  let distribution=a2/(denominator*denominator);
  let visibility=.5/max(nl*sqrt(nv*nv*(1.0-a2)+a2)+nv*sqrt(nl*nl*(1.0-a2)+a2),0.00001);
  return f*distribution*visibility*nl;
}
@fragment fn mainFragment(@location(0) uv:vec2<f32>,@location(1) materialUv:vec2<f32>,@location(2) color:vec4<f32>)->@location(0) vec4<f32> {
  let picture=textureSample(uTexture,uSampler,uv);
  let sampleNormal=textureSample(uNormal,uMapSampler,materialUv);
  let rms=clamp(textureSample(uSurface,uMapSampler,materialUv).rgb*surfaceUniforms.uFactors.rgb,vec3<f32>(0.0),vec3<f32>(1.0));
  if(picture.a<0.00001) { return vec4<f32>(0.0); }
  let view=surfaceUniforms.uNormalParams.z;
  if(view==2.0) { return picture*color; }
  if(view>=4.0) {
    let scalar=select(select(rms.b,rms.g,view==5.0),rms.r,view==4.0);
    return vec4<f32>(vec3<f32>(scalar)*picture.a,picture.a)*color;
  }
  let front=vec3<f32>(0.0,0.0,1.0);
  let decoded=sampleNormal.rgb/max(sampleNormal.a,0.00001)*2.0-1.0;
  var normal=front;
  if(sampleNormal.a>0.01 && dot(decoded,decoded)>0.001) {
    let blended=mix(front,decoded,surfaceUniforms.uNormalParams.x);
    if(dot(blended,blended)>0.001) { normal=normalize(blended); }
  }
  if(view==1.0) { return vec4<f32>((normal*.5+.5)*picture.a,picture.a)*color; }
  let albedo=select(pow(picture.rgb/picture.a,vec3<f32>(2.2)),vec3<f32>(.34),view==3.0);
  let influence=surfaceUniforms.uNormalParams.y;let roughness=max(.045,rms.r);let a2=pow(roughness,4.0);
  let weights=vec3<f32>(0.2126,0.7152,0.0722);
  let point=surfaceUniforms.uPoseX.xy+materialUv.x*surfaceUniforms.uPoseX.zw+materialUv.y*surfaceUniforms.uPoseY.xy;
  let tangent=normalize(surfaceUniforms.uPoseX.zw);let bitangent=normalize(surfaceUniforms.uPoseY.xy);
  var diffuseLight=vec3<f32>(0.0);var specularLight=vec3<f32>(0.0);
  var energy=dot(surfaceUniforms.uAmbient.rgb,weights);var gradedEnergy=energy*surfaceUniforms.uMeta.x;
  for(var index=0;index<i32(surfaceUniforms.uMeta.y);index++) {
    let position=sourceData(index,0);let delta=position.xy-point;let distanceSquared=dot(delta,delta);
    if(distanceSquared>=position.z*position.z) { continue; }
    let fraction=distanceSquared/(position.z*position.z);let window=1.0-fraction*fraction;
    let falloff=window*window/(1.0+distanceSquared);
    let direction=normalize(vec3<f32>(dot(delta,tangent),-dot(delta,bitangent),surfaceUniforms.uMeta.w));
    let isEmitter=position.w==surfaceUniforms.uMeta.z;
    let incidence=select(mix(max(direction.z,0.0),max(dot(normal,direction),0.0),influence),1.0,isEmitter);
    let physical=sourceData(index,1);let weight=dot(physical.rgb,weights)*falloff*incidence;
    energy+=weight;gradedEnergy+=weight*physical.a;
    if(isEmitter) { continue; }
    let halfway=normalize(direction+front);let schlick=pow(1.0-max(halfway.z,0.0),5.0);
    let dielectric=rms.b*(.04+.96*schlick);
    let fresnel=mix(vec3<f32>(dielectric),albedo+(1.0-albedo)*schlick,rms.g);
    var specular=reflection(front,direction,halfway,fresnel,a2);
    if(influence>0.0) { specular=mix(specular,reflection(normal,direction,halfway,fresnel,a2),influence); }
    let diffuse=(1.0-rms.g)*(1.0-dielectric)*incidence;
    diffuseLight+=sourceData(index,2).rgb*diffuse*falloff;
    specularLight+=physical.rgb*specular*falloff;
  }
  var saturation=surfaceUniforms.uMeta.x;if(energy>0.0) { saturation=gradedEnergy/energy; }
  var ambient=surfaceUniforms.uAmbient.rgb;let ceiling=surfaceUniforms.uAmbient.a;
  let ambientPeak=max(ambient.r,max(ambient.g,ambient.b));if(ambientPeak>ceiling) { ambient*=ceiling/ambientPeak; }
  let local=diffuseLight+specularLight;
  let budget=max(0.0,ceiling-max(ambient.r,max(ambient.g,ambient.b)));
  let peak=max(local.r,max(local.g,local.b));let knee=budget*.7;let shoulder=budget-knee;
  var gain=select(0.0,1.0,budget>0.0);if(budget>0.0 && peak>knee) { gain=(knee+shoulder*(peak-knee)/(shoulder+peak-knee))/peak; }
  let lit=albedo*(ambient+diffuseLight*gain)+specularLight*gain;
  var graded=max(vec3<f32>(0.0),mix(vec3<f32>(dot(lit,weights)),lit,saturation));
  if(surfaceUniforms.uEmission.a>0.0) {
    let emissionMap=textureSampleLevel(uEmissive,uMapSampler,materialUv,0.0);
    graded+=pow(emissionMap.rgb/max(emissionMap.a,.00001),vec3<f32>(2.2))*emissionMap.a*surfaceUniforms.uEmission.rgb;
  }
  let gradedPeak=max(graded.r,max(graded.g,graded.b));
  if(gradedPeak>ceiling) { graded*=ceiling/gradedPeak; }
  return vec4<f32>(pow(graded,vec3<f32>(1.0/2.2))*picture.a,picture.a)*color;
}`;

/** Borrows the face's atomic albedo/normal/RMS bundle and the scene's source table. */
export const createArtworkMaterialShaderFx = Effect.fn("createArtworkMaterialShaderFx")(
	function* () {
		const uniforms = new UniformGroup({
			uAmbient: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uEmission: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uMeta: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uNormalParams: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uFactors: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uPoseX: {
				value: new Float32Array(4),
				type: "vec4<f32>",
			},
			uPoseY: {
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
				surfaceUniforms: uniforms,
				uTexture: Texture.EMPTY.source,
				uSampler: Texture.EMPTY.source.style,
				uNormal: Texture.EMPTY.source,
				uLights: Texture.EMPTY.source,
				uSurface: Texture.WHITE.source,
				uEmissive: Texture.WHITE.source,
				uMapSampler: Texture.WHITE.source.style,
			},
		});
		return {
			shader,
			updateFx: Effect.fnUntraced(function* (input: createArtworkMaterialShaderFx.Input) {
				shader.resources.uTexture = input.texture.source;
				shader.resources.uSampler = input.texture.source.style;
				shader.resources.uNormal = input.normal.source;
				shader.resources.uLights = input.lights.texture.source;
				shader.resources.uSurface = input.surface.source;
				shader.resources.uEmissive = (input.emissive ?? Texture.WHITE).source;
				shader.resources.uMapSampler = input.surface.source.style;
				const ambient = readLightRadianceFn(input.ambient);
				uniforms.uniforms.uAmbient.set([
					ambient.red,
					ambient.green,
					ambient.blue,
					input.maxBrightness ** 2.2,
				]);
				const emission = input.material.emissive;
				const radiance = readLightRadianceFn({
					color:
						emission === undefined ? 0 : Number.parseInt(emission.color.slice(1), 16),
					intensity: emission?.intensity ?? 0,
				});
				uniforms.uniforms.uEmission.set([
					radiance.red,
					radiance.green,
					radiance.blue,
					emission?.intensity ?? 0,
				]);
				uniforms.uniforms.uMeta.set([
					input.ambientSaturation,
					input.lights.count,
					input.owner,
					input.settings.height,
				]);
				uniforms.uniforms.uNormalParams.set([
					input.material.normal?.strength ?? 0,
					input.material.normal?.influence ?? 0,
					{
						lit: 0,
						normal: 1,
						original: 2,
						clay: 3,
						roughness: 4,
						metallic: 5,
						specular: 6,
					}[input.settings.view],
					0,
				]);
				uniforms.uniforms.uFactors.set([
					input.material.roughness?.factor ?? 1,
					input.material.metallic?.factor ?? 0,
					input.material.specular?.factor ?? 0,
					0,
				]);
				uniforms.uniforms.uPoseX.set([
					...input.origin,
					...input.axisX,
				]);
				uniforms.uniforms.uPoseY.set([
					...input.axisY,
					0,
					0,
				]);
			}),
			closeFx: Effect.sync(() => shader.destroy()).pipe(
				Effect.ensuring(Effect.sync(() => uniforms.buffer?.destroy())),
			),
		} satisfies createArtworkMaterialShaderFx.Owner;
	},
);
