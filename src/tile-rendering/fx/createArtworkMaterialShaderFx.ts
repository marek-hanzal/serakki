import { lightSourceIndexShader } from "~/tile-rendering/constant/lightSourceIndexShader";
import { Effect } from "effect";
import {
	DataTexture,
	FloatType,
	LinearFilter,
	MeshBasicNodeMaterial,
	NearestFilter,
	RGBAFormat,
	UnsignedByteType,
	Vector3,
	Vector4,
	type Texture,
} from "three/webgpu";
import {
	Fn,
	materialOpacity,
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
		readonly createFaceFx: Effect.Effect<Face>;
		readonly closeFx: Effect.Effect<void>;
	}
	export interface Face {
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

interface FaceValues {
	input: createArtworkMaterialShaderFx.Input | undefined;
	readonly ambient: Vector4;
	readonly celestial: Vector3;
	readonly emission: Vector4;
	readonly meta: Vector4;
	readonly normalParams: Vector4;
	readonly factors: Vector4;
	readonly poseX: Vector4;
	readonly poseY: Vector4;
	readonly flat: Vector4;
}

/** The renderer can reuse one node build while each material keeps its own draw values. */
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
		white.minFilter = white.magFilter = LinearFilter;
		white.needsUpdate = true;
		// The builder reads these before object updates. Match each light table's sampler layout.
		const emptyIndex = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
		const emptyLights = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
		for (const table of [
			emptyIndex,
			emptyLights,
		]) {
			table.minFilter = table.magFilter = NearestFilter;
			table.needsUpdate = true;
		}
		const valuesByMaterial = new WeakMap<object, FaceValues>();
		const readValuesFn = (material: object | null) =>
			material === null ? undefined : valuesByMaterial.get(material);
		const zero = new Vector4();
		const zeroCelestial = new Vector3();
		const faceVec4Fn = (key: Exclude<keyof FaceValues, "input" | "celestial">) =>
			uniform(zero).onObjectUpdate(({ material }) => readValuesFn(material)?.[key] ?? zero);
		// Fallbacks share pixels. The sampler slots must still bind independent textures.
		const albedo = uniformTexture(white).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.texture ?? white,
		);
		const normal = uniformTexture(white).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.normal ?? white,
		);
		const surface = uniformTexture(white).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.surface ?? white,
		);
		const emissive = uniformTexture(white).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.emissive ?? white,
		);
		const lights = uniformTexture(emptyLights).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.lights?.texture ?? emptyLights,
		);
		const indexNode = uniformTexture(emptyIndex).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.sourceIndex?.texture ?? emptyIndex,
		);
		const indexBounds = uniform(zero).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.sourceIndex?.bounds ?? zero,
		);
		const indexLayout = uniform(zero).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.sourceIndex?.layout ?? zero,
		);
		const uAmbient = faceVec4Fn("ambient"),
			uEmission = faceVec4Fn("emission"),
			uMeta = faceVec4Fn("meta"),
			uNormalParams = faceVec4Fn("normalParams"),
			uFactors = faceVec4Fn("factors"),
			uPoseX = faceVec4Fn("poseX"),
			uPoseY = faceVec4Fn("poseY"),
			uFlat = faceVec4Fn("flat");
		const uCelestialLight = uniform(zeroCelestial).onObjectUpdate(
			({ material }) => readValuesFn(material)?.celestial ?? zeroCelestial,
		);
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
		const colorNode = shaded.rgb;
		const opacityNode = shaded.a.mul(materialOpacity);
		const createFaceFx = Effect.sync((): createArtworkMaterialShaderFx.Face => {
			const material = new MeshBasicNodeMaterial({
				transparent: true,
				alphaTest: 0.01,
				toneMapped: false,
			});
			material.colorNode = colorNode;
			material.opacityNode = opacityNode;
			const values: FaceValues = {
				input: undefined,
				ambient: new Vector4(),
				celestial: new Vector3(),
				emission: new Vector4(),
				meta: new Vector4(),
				normalParams: new Vector4(),
				factors: new Vector4(),
				poseX: new Vector4(),
				poseY: new Vector4(),
				flat: new Vector4(),
			};
			valuesByMaterial.set(material, values);
			return {
				material,
				updateFx: (input) =>
					Effect.sync(() => {
						values.input = input;
						const ambient = readLightRadianceFn(input.ambient);
						values.celestial.set(
							input.celestialLight?.[0] ?? 0,
							input.celestialLight?.[1] ?? 0,
							input.celestialLight?.[2] ?? 0,
						);
						values.ambient.set(
							ambient.red,
							ambient.green,
							ambient.blue,
							input.maxBrightness ** 2.2,
						);
						const emission = input.material?.emissive;
						const radiance = readLightRadianceFn({
							color:
								emission === undefined
									? 0
									: Number.parseInt(emission.color.slice(1), 16),
							intensity: emission?.intensity ?? 0,
						});
						values.emission.set(
							radiance.red,
							radiance.green,
							radiance.blue,
							emission?.intensity ?? 0,
						);
						values.meta.set(
							input.ambientSaturation,
							input.lights?.count ?? 0,
							input.owner,
							input.settings?.height ?? 1.25,
						);
						const definition = input.material;
						values.normalParams.set(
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
						values.factors.set(
							definition?.roughness?.factor ?? 1,
							definition?.metallic?.factor ?? 0,
							definition?.specular?.factor ?? 0,
							0,
						);
						values.poseX.set(...input.origin, ...input.axisX);
						values.poseY.set(...input.axisY, 0, 0);
						values.flat.set(
							input.flat?.red ?? 0,
							input.flat?.green ?? 0,
							input.flat?.blue ?? 0,
							0,
						);
					}),
				closeFx: Effect.sync(() => {
					valuesByMaterial.delete(material);
					values.input = undefined;
					// The nodes can still contain the last draw's borrowed resources.
					albedo.value = normal.value = surface.value = emissive.value = white;
					lights.value = emptyLights;
					indexNode.value = emptyIndex;
				}).pipe(Effect.ensuring(Effect.sync(() => material.dispose()))),
			};
		});
		return {
			createFaceFx,
			closeFx: Effect.sync(() => white.dispose()).pipe(
				Effect.ensuring(Effect.sync(() => emptyIndex.dispose())),
				Effect.ensuring(Effect.sync(() => emptyLights.dispose())),
			),
		} satisfies createArtworkMaterialShaderFx.Owner;
	},
);
