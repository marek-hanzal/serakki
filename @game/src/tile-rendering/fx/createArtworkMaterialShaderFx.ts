// long-file: 546 lines; one artwork material shader: the WGSL lobes are generated per transmission variant and fit the uniforms and textures that its faces bind and update.
import { LightFalloffCode } from "~/tile-rendering/constant/LightFalloffCode";
import type { CelestialLight } from "~/lighting/type/CelestialLight";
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
	Vector4,
	type Texture,
} from "three/webgpu";
import {
	Fn,
	materialOpacity,
	uniform,
	sampler,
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
		readonly transmission?: Texture;
		readonly surface?: Texture;
		readonly lights?: createArtworkLightSourcesFx.Frame;
		readonly settings?: ArtworkSurfaceLighting;
		readonly material?: MaterialSchema.Type;
		readonly ambient: Light;
		readonly celestialLight?: CelestialLight;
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
const reflectionCode = `${LightFalloffCode}
fn reflection(n:vec3<f32>,l:vec3<f32>,h:vec3<f32>,f:vec3<f32>,a2:f32)->vec3<f32> {
  let nl=max(dot(n,l),0.0);let nv=max(n.z,0.0001);let nh=max(dot(n,h),0.0);
  let denominator=max(nh*nh*(a2-1.0)+1.0,0.000001);
  let distribution=a2/(denominator*denominator);
  let visibility=.5/max(nl*sqrt(nv*nv*(1.0-a2)+a2)+nv*sqrt(nl*nl*(1.0-a2)+a2),0.00001);
  return f*distribution*visibility*nl;
}
`;
const reflectionResponseCode = `
    let halfway=normalize(direction+front);let schlick=pow(1.0-max(halfway.z,0.0),5.0);
    let dielectric=rms.b*(.04+.96*schlick);
    let fresnel=mix(vec3<f32>(dielectric),albedo+(1.0-albedo)*schlick,rms.g);
    var specular=reflection(front,direction,halfway,fresnel,a2);
    if(influence>0.0) { specular=mix(specular,reflection(normal,direction,halfway,fresnel,a2),influence); }
    let reflectedIncidence=mix(max(direction.z,0.0),max(dot(normal,direction),0.0),influence);
    let diffuse=(1.0-rms.g)*(1.0-dielectric)*reflectedIncidence;
    let diffuseRadiance=diffuseRadianceInput;
    diffuseLight+=diffuseRadiance*diffuse*falloff;
    specularLight+=physical.rgb*specular*falloff;
`;
const localLightCodeFn = (transmission: boolean) => `
    let position=textureLoad(uLights,vec2<i32>((index%64)*4+0,index/64),0);let delta=position.xy-point;let distanceSquared=dot(delta,delta);
    if(distanceSquared>=position.z*position.z) { continue; }
    let profile=textureLoad(uLights,vec2<i32>((index%64)*4+2,index/64),0).a;
    let falloff=lightFalloff(distanceSquared,position.z,profile);
    let lift=textureLoad(uLights,vec2<i32>((index%64)*4+3,index/64),0).r;
    let direction=normalize(vec3<f32>(dot(delta,tangent),-dot(delta,bitangent),uMeta.w+lift));
    let isEmitter=position.w==uMeta.z;
    if(isEmitter && uSelfLight.z>0.0) { continue; }
    let incidence=select(mix(max(direction.z,0.0),max(dot(normal,direction),0.0),influence),1.0,isEmitter);
    let physical=textureLoad(uLights,vec2<i32>((index%64)*4+1,index/64),0);let weight=dot(physical.rgb,weights)*falloff*incidence;
    energy+=weight;gradedEnergy+=weight*physical.a;
    ${
		transmission
			? `if(transport.a>0.0) {
      if(!isEmitter) {
        transmittedLight+=physical.rgb*falloff*transmissionLobe(transport,direction);
      }
    }`
			: ""
	}
    if(isEmitter) { continue; }
    let diffuseRadianceInput=textureLoad(uLights,vec2<i32>((index%64)*4+2,index/64),0).rgb;
    ${reflectionResponseCode}
`;
const selfLightCodeFn = (transmission: boolean) => `
  if(uSelfLight.z>0.0 && dot(uSelfSource.rgb,weights)>0.0) {
    // Evaluate the own source once, independently of Board radius and spatial bins.
    let delta=(uSelfLight.xy-materialUv)*vec2<f32>(1.0,-1.0);
    let falloff=uSelfLight.z/(1.0+9.0*dot(delta,delta));
    let direction=normalize(vec3<f32>(delta,0.25));
    let physical=uSelfSource;
    let diffuseRadianceInput=physical.rgb;
    let weight=dot(physical.rgb,weights)*falloff;
    energy+=weight;gradedEnergy+=weight*physical.a;
    ${reflectionResponseCode}
    ${transmission ? `transmittedLight+=physical.rgb*falloff*transmissionLobe(transport,normalize(vec3<f32>(delta,-0.11)));` : ""}
  }
`;
// Packed direction/weight come from the Studio diffusion bake. Lighting stays dynamic.
const transmissionCode = `fn transmissionLobe(transport:vec4<f32>,direction:vec3<f32>)->f32{
  let facing=dot(transport.xyz,direction);
  let back=clamp(0.25-facing,0.0,1.0);
  return transport.a*(0.22*max(facing,0.0)+0.7*back*sqrt(back));
}`;
const surfaceCodeFn = (transmission: boolean) => `fn serakkiSurface(
  picture:vec4<f32>, sampleNormal:vec4<f32>, surfaceSample:vec4<f32>, emissionSample:vec4<f32>,
  materialUv:vec2<f32>, uLights:texture_2d<f32>, uAmbient:vec4<f32>, uCelestialSun:vec4<f32>, uCelestialMoon:vec4<f32>, uEmission:vec4<f32>,
  uSelfSource:vec4<f32>, uSelfLight:vec4<f32>, uMeta:vec4<f32>, uNormalParams:vec4<f32>, uFactors:vec4<f32>, uPoseX:vec4<f32>, uPoseY:vec4<f32>, uFlat:vec4<f32>,uIndex:texture_2d<f32>,uIndexBounds:vec4<f32>,uIndexLayout:vec4<f32>
  ${transmission ? ",uTransmission:vec4<f32>,uPacked:texture_2d<f32>,uPackedSampler:sampler" : ""}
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
  ${
		transmission
			? `
  var transport=vec4<f32>(0.0);
  if(uMeta.y>0.0) {
    let packed=textureSampleLevel(uPacked,uPackedSampler,vec2<f32>(materialUv.x,1.0-materialUv.y),0.0).rgb;
    if(packed.b>0.004) {
      let xy=packed.rg*2.0-1.0;
      let mean=normalize(vec3<f32>(xy,max(0.0,1.0-abs(xy.x)-abs(xy.y))));
      transport=vec4<f32>(mean,packed.b*uTransmission.x);
    }
  }
  var transmittedLight=vec3<f32>(0.0);
  `
			: ""
  }
  var cursor=beginLightIndex(point,uIndexBounds,uIndexLayout);
  if(cursor.x<0){
    for(var index=0;index<i32(uMeta.y);index++){${localLightCodeFn(transmission)}}
  }else{
    for(var candidate=0;candidate<i32(uMeta.y);candidate++){
      let index=nextLightIndex(&cursor,uIndex,candidate,uIndexLayout);if(index<0){break;}
      ${localLightCodeFn(transmission)}
    }
  }
  ${selfLightCodeFn(transmission)}
  var saturation=uMeta.x;if(energy>0.0) { saturation=gradedEnergy/energy; }
  var ambient=uAmbient.rgb;let ceiling=uAmbient.a;
  let ambientPeak=max(ambient.r,max(ambient.g,ambient.b));if(ambientPeak>ceiling) { ambient*=ceiling/ambientPeak; }
  ${transmission ? "let transmitted=transmittedLight*mix(vec3<f32>(.25),albedo,.75);" : ""}
  let local=diffuseLight+specularLight${transmission ? "+transmitted" : ""};
  let budget=max(0.0,ceiling-max(ambient.r,max(ambient.g,ambient.b)));
  let peak=max(local.r,max(local.g,local.b));let knee=budget*.7;let shoulder=budget-knee;
  var gain=select(0.0,1.0,budget>0.0);if(budget>0.0 && peak>knee) { gain=(knee+shoulder*(peak-knee)/(shoulder+peak-knee))/peak; }
  // The key redistributes the existing Item ambient. Reserve lamp headroom against the
  // same unmodulated ambient so an unlit facet cannot boost a neighboring lamp.
  var ambientResponse=1.0;var celestialSpecular=vec3<f32>(0.0);
  let celestial=array<vec4<f32>,2>(uCelestialSun,uCelestialMoon);
  for(var body=0u;body<2u;body++) {
    let key=celestial[body];
    if(key.w<=0.0 || dot(key.xyz,key.xyz)<0.000001) { continue; }
    let direction=normalize(key.xyz);
    ambientResponse+=key.w*(max(dot(normal,direction),0.0)-max(direction.z,0.0))*influence;
    let halfwayVector=direction+front;
    if(dot(halfwayVector,halfwayVector)<0.000001) { continue; }
    let halfway=normalize(halfwayVector);let schlick=pow(1.0-max(halfway.z,0.0),5.0);
    let dielectric=rms.b*(.04+.96*schlick);
    let fresnel=mix(vec3<f32>(dielectric),albedo+(1.0-albedo)*schlick,rms.g);
    var specular=reflection(front,direction,halfway,fresnel,a2);
    if(influence>0.0) { specular=mix(specular,reflection(normal,direction,halfway,fresnel,a2),influence); }
    celestialSpecular+=ambient*key.w*specular;
  }
  let lit=albedo*(ambient*ambientResponse+diffuseLight*gain)+celestialSpecular+specularLight*gain${transmission ? "+transmitted*gain" : ""};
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
	readonly celestialSun: Vector4;
	readonly celestialMoon: Vector4;
	readonly emission: Vector4;
	readonly meta: Vector4;
	readonly normalParams: Vector4;
	readonly factors: Vector4;
	readonly transport: Vector4;
	readonly selfLight: Vector4;
	readonly selfSource: Vector4;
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
		const faceVec4Fn = (key: Exclude<keyof FaceValues, "input">) =>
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
		const transmissionMap = uniformTexture(white).onObjectUpdate(
			({ material }) => readValuesFn(material)?.input?.transmission ?? white,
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
		const uCelestialSun = faceVec4Fn("celestialSun"),
			uCelestialMoon = faceVec4Fn("celestialMoon");
		const uTransmission = faceVec4Fn("transport");
		const uSelfLight = faceVec4Fn("selfLight");
		const uSelfSource = faceVec4Fn("selfSource");
		const createShadedFn = (transmission: boolean) => {
			const shadeFn = wgslFn(surfaceCodeFn(transmission), [
				wgsl(reflectionCode),
				...(transmission
					? [
							wgsl(transmissionCode),
						]
					: []),
				wgsl(lightSourceIndexShader),
			]);
			const shaded = Fn(() =>
				vec4()
					.toVar()
					.assign(
						shadeFn({
							...(transmission
								? {
										uTransmission,
										uPacked: transmissionMap,
										uPackedSampler: sampler(transmissionMap),
									}
								: {}),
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
							uCelestialSun,
							uCelestialMoon,
							uEmission,
							uSelfSource,
							uSelfLight,
							uMeta,
							uNormalParams,
							uFactors,
							uPoseX,
							uPoseY,
							uFlat,
						}),
					),
			)();
			return {
				color: shaded.rgb,
				opacity: shaded.a.mul(materialOpacity),
			};
		};
		const baseline = createShadedFn(false);
		const transmissive = createShadedFn(true);
		const createFaceFx = Effect.sync((): createArtworkMaterialShaderFx.Face => {
			const material = new MeshBasicNodeMaterial({
				transparent: true,
				alphaTest: 0.01,
				toneMapped: false,
			});
			material.colorNode = baseline.color;
			material.opacityNode = baseline.opacity;
			let usesTransmission = false;
			const values: FaceValues = {
				input: undefined,
				ambient: new Vector4(),
				celestialSun: new Vector4(),
				celestialMoon: new Vector4(),
				emission: new Vector4(),
				meta: new Vector4(),
				normalParams: new Vector4(),
				factors: new Vector4(),
				transport: new Vector4(),
				selfLight: new Vector4(),
				selfSource: new Vector4(),
				poseX: new Vector4(),
				poseY: new Vector4(),
				flat: new Vector4(),
			};
			const updateTransmissionFn = (input: createArtworkMaterialShaderFx.Input) => {
				const transport = input.material?.translucency;
				const active =
					transport !== undefined &&
					transport.strength > 0 &&
					input.settings?.enabled === true &&
					input.transmission !== undefined;
				if (active !== usesTransmission) {
					usesTransmission = active;
					const nodes = active ? transmissive : baseline;
					material.colorNode = nodes.color;
					material.opacityNode = nodes.opacity;
					material.needsUpdate = true;
				}
				if (active) {
					values.transport.set(transport.strength, 0, 0, 0);
				}
			};
			valuesByMaterial.set(material, values);
			return {
				material,
				updateFx: (input) =>
					Effect.sync(() => {
						values.input = input;
						const ambient = readLightRadianceFn(input.ambient);
						values.celestialSun.set(
							input.celestialLight?.[0] ?? 0,
							input.celestialLight?.[1] ?? 0,
							input.celestialLight?.[2] ?? 0,
							input.celestialLight?.[3] ?? 0,
						);
						values.celestialMoon.set(
							input.celestialLight?.[4] ?? 0,
							input.celestialLight?.[5] ?? 0,
							input.celestialLight?.[6] ?? 0,
							input.celestialLight?.[7] ?? 0,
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
							input.settings?.height ?? 2,
						);
						const definition = input.material;
						const selfSource = input.lights?.selfLights.get(input.owner);
						values.selfSource.set(
							selfSource?.red ?? 0,
							selfSource?.green ?? 0,
							selfSource?.blue ?? 0,
							selfSource?.saturation ?? 1,
						);
						values.selfLight.set(
							definition?.selfLight?.x ?? 0,
							definition?.selfLight?.y ?? 0,
							definition?.selfLight?.strength ?? 0,
							0,
						);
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
						updateTransmissionFn(input);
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
					albedo.value =
						normal.value =
						surface.value =
						emissive.value =
						transmissionMap.value =
							white;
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
