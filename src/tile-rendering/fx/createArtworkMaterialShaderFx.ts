import { lightSourceIndexShader } from "~/tile-rendering/constant/lightSourceIndexShader";
import { Effect } from "effect";
import {
	DataTexture,
	LinearFilter,
	MeshBasicNodeMaterial,
	RGBAFormat,
	UnsignedByteType,
	Vector3,
	Vector4,
	type Texture,
} from "three/webgpu";
import {
	Fn,
	materialOpacity,
	texture,
	uniform,
	uniformTexture,
	uv,
	vec2,
	vec4,
	wgsl,
	wgslFn,
} from "three/tsl";
import type { LightSourceIndex } from "~/tile-rendering/type/LightSourceIndex";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";

export namespace createArtworkMaterialShaderFx {
	export interface Owner {
		readonly material: MeshBasicNodeMaterial;
		readonly updateFx: (input: Input) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
	export interface Input {
		readonly sourceIndex?: LightSourceIndex;
		readonly texture: Texture;
		readonly normal?: Texture;
		readonly surface?: Texture;
		readonly lights?: createArtworkLightSourcesFx.Frame;
		readonly settings?: ArtworkSurfaceLighting;
		readonly material?: MaterialSchema.Type;
		readonly ambient: Light;
		readonly celestialLight?: readonly [
			number,
			number,
			number,
		];
		readonly emissive?: Texture;
		readonly maxBrightness: number;
		readonly ambientSaturation: number;
		readonly owner: number;
		readonly flat?: LightRadiance;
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

// GGX/Smith/Schlick, source-weighted saturation and bounded exposure are Serakki's
// stylized material policy. Three owns geometry, bindings, depth and output conversion.
const reflectionCode = `fn reflection(n:vec3<f32>,l:vec3<f32>,h:vec3<f32>,f:vec3<f32>,a2:f32)->vec3<f32> {
  let nl=max(dot(n,l),0.0);let nv=max(n.z,0.0001);let nh=max(dot(n,h),0.0);
  let denominator=max(nh*nh*(a2-1.0)+1.0,0.000001);
  let distribution=a2/(denominator*denominator);
  let visibility=.5/max(nl*sqrt(nv*nv*(1.0-a2)+a2)+nv*sqrt(nl*nl*(1.0-a2)+a2),0.00001);
  return f*distribution*visibility*nl;
}
`;
const localLightCode = `
    let position=textureLoad(uLights,vec2<i32>((index%64)*3+0,index/64),0);let delta=position.xy-point;let distanceSquared=dot(delta,delta);
    if(distanceSquared>=position.z*position.z) { continue; }
    let fraction=distanceSquared/(position.z*position.z);let window=1.0-fraction*fraction;
    let falloff=window*window/(1.0+distanceSquared);
    let direction=normalize(vec3<f32>(dot(delta,tangent),-dot(delta,bitangent),uMeta.w));
    let isEmitter=position.w==uMeta.z;
    let incidence=select(mix(max(direction.z,0.0),max(dot(normal,direction),0.0),influence),1.0,isEmitter);
    let physical=textureLoad(uLights,vec2<i32>((index%64)*3+1,index/64),0);let weight=dot(physical.rgb,weights)*falloff*incidence;
    energy+=weight;gradedEnergy+=weight*physical.a;
    if(isEmitter) { continue; }
    let halfway=normalize(direction+front);let schlick=pow(1.0-max(halfway.z,0.0),5.0);
    let dielectric=rms.b*(.04+.96*schlick);
    let fresnel=mix(vec3<f32>(dielectric),albedo+(1.0-albedo)*schlick,rms.g);
    var specular=reflection(front,direction,halfway,fresnel,a2);
    if(influence>0.0) { specular=mix(specular,reflection(normal,direction,halfway,fresnel,a2),influence); }
    let diffuse=(1.0-rms.g)*(1.0-dielectric)*incidence;
    diffuseLight+=textureLoad(uLights,vec2<i32>((index%64)*3+2,index/64),0).rgb*diffuse*falloff;
    specularLight+=physical.rgb*specular*falloff;
`;
const surfaceCode = `fn serakkiSurface(
  picture:vec4<f32>, sampleNormal:vec4<f32>, surfaceSample:vec4<f32>, emissionSample:vec4<f32>,
  materialUv:vec2<f32>, uLights:texture_2d<f32>, uAmbient:vec4<f32>, uCelestialLight:vec3<f32>, uEmission:vec4<f32>,
  uMeta:vec4<f32>, uNormalParams:vec4<f32>, uFactors:vec4<f32>, uPoseX:vec4<f32>, uPoseY:vec4<f32>, uFlat:vec4<f32>,uIndex:texture_2d<f32>,uIndexBounds:vec4<f32>,uIndexLayout:vec4<f32>
)->vec4<f32> {
  let rms=clamp(surfaceSample.rgb*uFactors.rgb,vec3<f32>(0.0),vec3<f32>(1.0));
  if(picture.a<0.00001) { return vec4<f32>(0.0); }
  let view=uNormalParams.z;
  if(view==2.0) { return picture; }
  if(view>=4.0) {
    let scalar=select(select(rms.b,rms.g,view==5.0),rms.r,view==4.0);
    return vec4<f32>(vec3<f32>(scalar),picture.a);
  }
  let front=vec3<f32>(0.0,0.0,1.0);
  let decoded=sampleNormal.rgb*2.0-1.0;
  var normal=front;
  if(sampleNormal.a>0.01 && dot(decoded,decoded)>0.001) {
    let blended=mix(front,decoded,uNormalParams.x);
    if(dot(blended,blended)>0.001) { normal=normalize(blended); }
  }
  if(view==1.0) { return vec4<f32>((normal*.5+.5),picture.a); }
  if(uNormalParams.w==0.0) {
    let lit=picture.rgb*uFlat.rgb;
    let weights=vec3<f32>(0.2126,0.7152,0.0722);
    var graded=max(vec3<f32>(0.0),mix(vec3<f32>(dot(lit,weights)),lit,uMeta.x));
    graded+=emissionSample.rgb*emissionSample.a*uEmission.rgb;
    let peak=max(graded.r,max(graded.g,graded.b));
    if(peak>uAmbient.a) { graded*=uAmbient.a/peak; }
    return vec4<f32>(graded,picture.a);
  }
  let albedo=select(picture.rgb,vec3<f32>(.34),view==3.0);
  let influence=uNormalParams.y;let roughness=max(.045,rms.r);let a2=pow(roughness,4.0);
  let weights=vec3<f32>(0.2126,0.7152,0.0722);
  let point=uPoseX.xy+materialUv.x*uPoseX.zw+materialUv.y*uPoseY.xy;
  let tangent=normalize(uPoseX.zw);let bitangent=normalize(uPoseY.xy);
  var diffuseLight=vec3<f32>(0.0);var specularLight=vec3<f32>(0.0);
  var energy=dot(uAmbient.rgb,weights);var gradedEnergy=energy*uMeta.x;
  var cursor=beginLightIndex(point,uIndexBounds,uIndexLayout);
  if(cursor.x<0){
    for(var index=0;index<i32(uMeta.y);index++){${localLightCode}}
  }else{
    for(var candidate=0;candidate<i32(uMeta.y);candidate++){
      let index=nextLightIndex(&cursor,uIndex,candidate,uIndexLayout);if(index<0){break;}
      ${localLightCode}
    }
  }
  var saturation=uMeta.x;if(energy>0.0) { saturation=gradedEnergy/energy; }
  var ambient=uAmbient.rgb;let ceiling=uAmbient.a;
  let ambientPeak=max(ambient.r,max(ambient.g,ambient.b));if(ambientPeak>ceiling) { ambient*=ceiling/ambientPeak; }
  let local=diffuseLight+specularLight;
  let budget=max(0.0,ceiling-max(ambient.r,max(ambient.g,ambient.b)));
  let peak=max(local.r,max(local.g,local.b));let knee=budget*.7;let shoulder=budget-knee;
  var gain=select(0.0,1.0,budget>0.0);if(budget>0.0 && peak>knee) { gain=(knee+shoulder*(peak-knee)/(shoulder+peak-knee))/peak; }
  // The key redistributes the existing Item ambient. Reserve lamp headroom against the
  // same unmodulated ambient so an unlit facet cannot boost a neighboring lamp.
  let ambientResponse=max(1.0-uCelestialLight.z*influence,1.0+dot(normal-front,uCelestialLight)*influence);
  let lit=albedo*(ambient*ambientResponse+diffuseLight*gain)+specularLight*gain;
  var graded=max(vec3<f32>(0.0),mix(vec3<f32>(dot(lit,weights)),lit,saturation));
  if(uEmission.a>0.0) {
    let emissionMap=emissionSample;
    graded+=emissionMap.rgb*emissionMap.a*uEmission.rgb;
  }
  let gradedPeak=max(graded.r,max(graded.g,graded.b));
  if(gradedPeak>ceiling) { graded*=ceiling/gradedPeak; }
  return vec4<f32>(graded,picture.a);
}`;

export const createArtworkMaterialShaderFx = Effect.fn("createArtworkMaterialShaderFx")(
	function* () {
		const white = new DataTexture(
			new Uint8Array([
				255,
				255,
				255,
				255,
			]),
			1,
			1,
			RGBAFormat,
			UnsignedByteType,
		);
		white.generateMipmaps = false;
		white.minFilter = white.magFilter = LinearFilter;
		white.needsUpdate = true;
		const albedo = texture(white),
			normal = texture(white),
			surface = texture(white),
			emissive = texture(white),
			lights = texture(white);
		const indexNode = uniformTexture(white),
			indexBounds = uniform(new Vector4(0, 0, 0, 0)),
			indexLayout = uniform(new Vector4(0, 0, 0, 0));
		let previousSourceIndex: LightSourceIndex | undefined;
		const uAmbient = uniform(new Vector4()),
			uCelestialLight = uniform(new Vector3()),
			uEmission = uniform(new Vector4()),
			uMeta = uniform(new Vector4()),
			uNormalParams = uniform(new Vector4()),
			uFactors = uniform(new Vector4()),
			uPoseX = uniform(new Vector4()),
			uPoseY = uniform(new Vector4()),
			uFlat = uniform(new Vector4());
		const shadeFn = wgslFn(surfaceCode, [
			wgsl(reflectionCode),
			wgsl(lightSourceIndexShader),
		]);
		const shaded = Fn(() =>
			vec4()
				.toVar()
				.assign(
					shadeFn({
						uIndex: indexNode,
						uIndexBounds: indexBounds,
						uIndexLayout: indexLayout,
						picture: albedo,
						sampleNormal: normal,
						surfaceSample: surface,
						emissionSample: emissive,
						materialUv: vec2(uv().x, uv().y.oneMinus()),
						uLights: lights,
						uAmbient,
						uCelestialLight,
						uEmission,
						uMeta,
						uNormalParams,
						uFactors,
						uPoseX,
						uPoseY,
						uFlat,
					}),
				),
		)();
		const material = new MeshBasicNodeMaterial({
			transparent: true,
			alphaTest: 0.01,
			toneMapped: false,
		});
		material.colorNode = shaded.rgb;
		material.opacityNode = shaded.a.mul(materialOpacity);
		return {
			material,
			updateFx: Effect.fnUntraced(function* (input: createArtworkMaterialShaderFx.Input) {
				albedo.value = input.texture;
				if (input.sourceIndex !== previousSourceIndex) {
					previousSourceIndex = input.sourceIndex;
					indexNode.value = input.sourceIndex?.texture ?? white;
					// The index owner updates these shared vectors before any material is rendered.
					indexBounds.value = input.sourceIndex?.bounds ?? new Vector4(0, 0, 0, 0);
					indexLayout.value = input.sourceIndex?.layout ?? new Vector4(0, 0, 0, 0);
				}
				normal.value = input.normal ?? white;
				surface.value = input.surface ?? white;
				emissive.value = input.emissive ?? white;
				lights.value = input.lights?.texture ?? white;
				const ambient = readLightRadianceFn(input.ambient);
				uCelestialLight.value.set(
					input.celestialLight?.[0] ?? 0,
					input.celestialLight?.[1] ?? 0,
					input.celestialLight?.[2] ?? 0,
				);
				uAmbient.value.set(
					ambient.red,
					ambient.green,
					ambient.blue,
					input.maxBrightness ** 2.2,
				);
				const emission = input.material?.emissive;
				const radiance = readLightRadianceFn({
					color:
						emission === undefined ? 0 : Number.parseInt(emission.color.slice(1), 16),
					intensity: emission?.intensity ?? 0,
				});
				uEmission.value.set(
					radiance.red,
					radiance.green,
					radiance.blue,
					emission?.intensity ?? 0,
				);
				uMeta.value.set(
					input.ambientSaturation,
					input.lights?.count ?? 0,
					input.owner,
					input.settings?.height ?? 1.25,
				);
				const definition = input.material;
				uNormalParams.value.set(
					input.normal === undefined ? 0 : (definition?.normal?.strength ?? 0),
					definition?.normal?.influence ?? 0,
					{
						lit: 0,
						normal: 1,
						original: 2,
						clay: 3,
						roughness: 4,
						metallic: 5,
						specular: 6,
					}[input.settings?.view ?? "lit"],
					input.settings?.enabled ? 1 : 0,
				);
				uFactors.value.set(
					definition?.roughness?.factor ?? 1,
					definition?.metallic?.factor ?? 0,
					definition?.specular?.factor ?? 0,
					0,
				);
				uPoseX.value.set(...input.origin, ...input.axisX);
				uPoseY.value.set(...input.axisY, 0, 0);
				uFlat.value.set(
					input.flat?.red ?? 0,
					input.flat?.green ?? 0,
					input.flat?.blue ?? 0,
					0,
				);
			}),
			closeFx: Effect.sync(() => material.dispose()).pipe(
				Effect.ensuring(Effect.sync(() => white.dispose())),
			),
		} satisfies createArtworkMaterialShaderFx.Owner;
	},
);
