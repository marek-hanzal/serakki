import { Effect, Exit, Scope } from "effect";
import {
	Matrix,
	Mesh,
	MeshGeometry,
	RenderTexture,
	Shader,
	Sprite,
	Texture,
	UniformGroup,
} from "pixi.js";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
export namespace createAtmosphereShadowHandoffFx {
	export interface Frame {
		readonly width: number;
		readonly height: number;
		readonly resolution: number;
		readonly camera: Readonly<Pick<Matrix, "a" | "b" | "c" | "d" | "tx" | "ty">>;
		readonly progress?: number;
	}
}

const vertex = `
in vec2 aPosition; in vec2 aUV; out vec2 vUV;
uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main() { vUV=aUV; gl_Position=vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.0)).xy,0.0,1.0); }
`;
const fragment = `
in vec2 vUV; out vec4 finalColor;
uniform sampler2D uSource; uniform sampler2D uTarget;
uniform mat3 uMapping; uniform vec4 uViewport; uniform vec4 uCapture;
void main() {
 vec2 p=(uMapping*vec3(vUV*uViewport.xy,1.0)).xy;
 vec2 uv=p/uCapture.xy;
 float edge=min(min(p.x,p.y),min(uCapture.x-p.x,uCapture.y-p.y));
 float source=texture(uSource,clamp(uv,vec2(0.0),vec2(1.0))).r;
 float target=texture(uTarget,vUV).r;
 float coverage=max(source*(1.0-uCapture.z),target*uCapture.z);
 finalColor=vec4(vec3(mix(target,coverage,smoothstep(-8.0,0.0,edge))),1.0);
}
`;
const gpu = `
struct Globals { uProjectionMatrix: mat3x3<f32>, uWorldTransformMatrix: mat3x3<f32>, uWorldColorAlpha: vec4<f32>, uResolution: vec2<f32>, };
struct Local { uTransformMatrix: mat3x3<f32>, uColor: vec4<f32>, uRound: f32, };
@group(0) @binding(0) var<uniform> globals: Globals;
@group(1) @binding(0) var<uniform> local: Local;
struct Output { @builtin(position) position: vec4<f32>, @location(0) uv: vec2<f32>, };
@vertex fn mainVertex(@location(0) position: vec2<f32>, @location(1) uv: vec2<f32>) -> Output {
 return Output(vec4<f32>((globals.uProjectionMatrix*globals.uWorldTransformMatrix*local.uTransformMatrix*vec3<f32>(position,1.0)).xy,0.0,1.0),uv);
}
struct Capture { uMapping: mat3x3<f32>, uViewport: vec4<f32>, uCapture: vec4<f32>, };
@group(2) @binding(0) var<uniform> capture: Capture;
@group(2) @binding(1) var uSource: texture_2d<f32>;
@group(2) @binding(2) var uTarget: texture_2d<f32>;
@group(2) @binding(3) var uSampler: sampler;
@fragment fn mainFragment(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
 let p=(capture.uMapping*vec3<f32>(uv*capture.uViewport.xy,1.0)).xy;
 let edge=min(min(p.x,p.y),min(capture.uCapture.x-p.x,capture.uCapture.y-p.y));
 let source=textureSample(uSource,uSampler,clamp(p/capture.uCapture.xy,vec2<f32>(0.0),vec2<f32>(1.0))).r;
 let target=textureSample(uTarget,uSampler,uv).r;
 let coverage=max(source*(1.0-capture.uCapture.z),target*capture.uCapture.z);
 return vec4<f32>(vec3<f32>(mix(target,coverage,smoothstep(-8.0,0.0,edge))),1.0);
}
`;

/** Two lazy viewport targets retain visible atmospheric coverage, never historical body directions. */
export const createAtmosphereShadowHandoffFx = Effect.fn("createAtmosphereShadowHandoffFx")(
	function* (application: PixiApplicationOwner) {
		const scope = yield* Scope.make();
		let closed = false;
		let displayed:
			| {
					mask: Texture;
					width: number;
					height: number;
					camera: Matrix;
			  }
			| undefined;
		let source:
			| {
					index: 0 | 1;
					width: number;
					height: number;
					camera: Matrix;
			  }
			| undefined;
		const closeFx = (yield* Effect.cached(
			Effect.sync(() => {
				closed = true;
				displayed = undefined;
				source = undefined;
			}).pipe(Effect.ensuring(Scope.close(scope, Exit.void)), Effect.uninterruptible),
		)).pipe(Effect.uninterruptible);
		const resourcesFx = yield* Effect.cached(
			Effect.gen(function* () {
				const targetFx = Effect.acquireRelease(
					Effect.sync(() =>
						RenderTexture.create({
							width: 1,
							height: 1,
							resolution: 1,
							scaleMode: "linear",
						}),
					),
					(texture) => Effect.sync(() => texture.destroy(true)),
				);
				const targets = yield* Effect.all([
					targetFx,
					targetFx,
				]);
				const geometry = yield* Effect.acquireRelease(
					Effect.sync(() => new MeshGeometry({})),
					(geometry) => Effect.sync(() => geometry.destroy(true)),
				);
				const uniforms = new UniformGroup({
					uMapping: {
						value: new Matrix(),
						type: "mat3x3<f32>",
					},
					uViewport: {
						value: new Float32Array(4),
						type: "vec4<f32>",
					},
					uCapture: {
						value: new Float32Array(4),
						type: "vec4<f32>",
					},
				});
				yield* Effect.addFinalizer(() => Effect.sync(() => uniforms.buffer?.destroy()));
				const shader = yield* Effect.acquireRelease(
					Effect.sync(() =>
						Shader.from({
							gl: {
								vertex,
								fragment,
							},
							gpu: {
								vertex: {
									source: gpu,
									entryPoint: "mainVertex",
								},
								fragment: {
									source: gpu,
									entryPoint: "mainFragment",
								},
							},
							resources: {
								capture: uniforms,
								uSource: Texture.EMPTY.source,
								uTarget: Texture.EMPTY.source,
								uSampler: targets[0].source.style,
							},
						}),
					),
					(shader) => Effect.sync(() => shader.destroy()),
				);
				const mesh = yield* Effect.acquireRelease(
					Effect.sync(
						() =>
							new Mesh({
								geometry,
								shader,
							}),
					),
					(mesh) => Effect.sync(() => mesh.destroy()),
				);
				const copy = yield* Effect.acquireRelease(
					Effect.sync(() => new Sprite(Texture.EMPTY)),
					(sprite) => Effect.sync(() => sprite.destroy()),
				);
				return {
					targets,
					geometry,
					uniforms,
					shader,
					mesh,
					copy,
				};
			}).pipe(Scope.provide(scope), Effect.uninterruptible),
		);
		const captureFx = Effect.gen(function* () {
			if (closed || displayed === undefined) return;
			const { targets, copy } = yield* resourcesFx;
			const index = displayed.mask === targets[1] ? 1 : 0;
			if (displayed.mask !== targets[index]) {
				const target = targets[index];
				target.resize(displayed.width, displayed.height, 1);
				copy.texture = displayed.mask;
				copy.width = displayed.width;
				copy.height = displayed.height;
				try {
					application.app.renderer.render({
						container: copy,
						target,
						clear: true,
					});
				} finally {
					copy.texture = Texture.EMPTY;
				}
			}
			source = {
				...displayed,
				index,
			};
			displayed = {
				...displayed,
				mask: targets[index],
			};
		}).pipe(Effect.uninterruptible);
		const renderFx = (mask: Texture, frame: createAtmosphereShadowHandoffFx.Frame) =>
			Effect.gen(function* () {
				if (closed) return mask;
				let result: Texture = mask;
				const progress = frame.progress;
				if (source !== undefined && progress !== undefined) {
					const { targets, geometry, uniforms, shader, mesh } = yield* resourcesFx;
					const output = targets[source.index === 0 ? 1 : 0];
					output.resize(frame.width, frame.height, Math.min(1, frame.resolution));
					const camera = new Matrix(
						frame.camera.a,
						frame.camera.b,
						frame.camera.c,
						frame.camera.d,
						frame.camera.tx,
						frame.camera.ty,
					);
					uniforms.uniforms.uMapping.copyFrom(camera).invert().prepend(source.camera);
					uniforms.uniforms.uViewport.set([
						frame.width,
						frame.height,
						0,
						0,
					]);
					uniforms.uniforms.uCapture.set([
						source.width,
						source.height,
						progress,
						0,
					]);
					geometry.positions = new Float32Array([
						0,
						0,
						frame.width,
						0,
						frame.width,
						frame.height,
						0,
						frame.height,
					]);
					shader.resources.uSource = targets[source.index].source;
					shader.resources.uTarget = mask.source;
					application.app.renderer.render({
						container: mesh,
						target: output,
						clear: true,
					});
					result = output;
				} else if (source !== undefined) {
					source = undefined;
					const { targets } = yield* resourcesFx;
					for (const target of targets) target.resize(1, 1, 1);
				}
				displayed = {
					mask: result,
					width: frame.width,
					height: frame.height,
					camera: new Matrix(
						frame.camera.a,
						frame.camera.b,
						frame.camera.c,
						frame.camera.d,
						frame.camera.tx,
						frame.camera.ty,
					),
				};
				return result;
			});
		return {
			captureFx,
			renderFx,
			closeFx,
		};
	},
);
