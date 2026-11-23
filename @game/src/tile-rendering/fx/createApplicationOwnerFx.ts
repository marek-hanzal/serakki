// long-file: 349 lines; one WebGPU application owner: renderer, isometric camera, render pipeline, bloom and fog, frame loop and resize share one host generation and close Scope.
import { Effect, Exit, Scope } from "effect";
import {
	ACESFilmicToneMapping,
	Group,
	Layers,
	Matrix4,
	Quaternion,
	OrthographicCamera,
	RenderPipeline,
	Scene,
	Vector3,
	WebGPURenderer,
	WebGPUCoordinateSystem,
} from "three/webgpu";
import { pass, vec4 } from "three/tsl";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { createAtmosphereBloomFx } from "~/tile-rendering/fx/createAtmosphereBloomFx";
import { createAtmosphereFogFx } from "~/tile-rendering/fx/createAtmosphereFogFx";
import { readGraphicsAvailabilityFx } from "~/tile-rendering/fx/readGraphicsAvailabilityFx";
import { createDemandFrameLoopFx } from "~/tile-rendering/fx/createDemandFrameLoopFx";

export namespace createApplicationOwnerFx {
	export interface Props {
		readonly host: HTMLElement;
		readonly reportCriticalFailureFn: (cause: unknown) => void;
	}
}

const hostGenerations = new WeakMap<HTMLElement, number>();
const rightX = Math.SQRT1_2;
const upXY = -Math.SQRT1_2 / 2;

/** One WebGPU canvas, fixed isometric projection and demand-driven linear-light composition. */
export const createApplicationOwnerFx = Effect.fn("createApplicationOwnerFx")(function* ({
	host,
	reportCriticalFailureFn,
}: createApplicationOwnerFx.Props) {
	const scope = yield* Scope.make();
	let closed = false;
	let initialized = false;
	const closeExitFx = yield* Effect.cached(
		Effect.gen(function* () {
			closed = true;
			yield* Scope.close(scope, Exit.void);
		}).pipe(Effect.exit, Effect.uninterruptible),
	);
	const closeFx = closeExitFx.pipe(
		Effect.flatMap((exit) => exit),
		Effect.uninterruptible,
	);
	return yield* Effect.gen(function* () {
		const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
		if (!(yield* readGraphicsAvailabilityFx()))
			return yield* Effect.fail(new Error("WebGPU is required to render the Board."));
		const screen = {
			width: Math.max(1, host.clientWidth),
			height: Math.max(1, host.clientHeight),
		};
		const renderer = yield* Effect.acquireRelease(
			Effect.sync(
				() =>
					new WebGPURenderer({
						antialias: false,
						alpha: true,
						powerPreference: "high-performance",
					}),
			),
			(renderer) =>
				Effect.sync(() => renderer.domElement.remove()).pipe(
					Effect.ensuring(Effect.promise(() => renderer.dispose())),
					Effect.catchCause((cause) =>
						initialized ? Effect.failCause(cause) : Effect.void,
					),
				),
		);
		const hostGeneration = (hostGenerations.get(host) ?? 0) + 1;
		hostGenerations.set(host, hostGeneration);
		// Native initialization cannot be cancelled. Retire late allocations only after it settles.
		yield* Effect.tryPromise({
			try: () => renderer.init(),
			catch: (cause) => cause,
		}).pipe(
			Effect.tap(() =>
				Effect.sync(() => {
					initialized = true;
				}),
			),
			Effect.uninterruptible,
		);
		if (renderer.coordinateSystem !== WebGPUCoordinateSystem)
			return yield* Effect.fail(new Error("The Board requires the native WebGPU backend."));
		if (hostGenerations.get(host) !== hostGeneration)
			return yield* Effect.fail(new Error("A newer scene already owns this host."));
		renderer.setPixelRatio(1);
		renderer.setSize(screen.width, screen.height, false);
		renderer.setClearColor(0, 0);
		renderer.toneMapping = ACESFilmicToneMapping;
		const canvas = renderer.domElement;
		canvas.dataset.ui = "BoardCanvas";
		canvas.className = "block size-full touch-none";
		host.replaceChildren(canvas);
		const scene = new Scene();
		const backgroundScene = new Scene();
		const stage = new Group();
		stage.name = "BoardWorld";
		// Authored Board Y grows down; native world Y grows toward the back of this view.
		stage.scale.y = -1;
		scene.add(stage);
		const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 200000);
		camera.up.set(0, 0, 1);
		const direction = new Vector3(1, -1, Math.sqrt(2 / 3)).normalize();
		camera.position.copy(direction).multiplyScalar(65536);
		camera.lookAt(0, 0, 0);
		const right = new Vector3(rightX, rightX, 0);
		const up = new Vector3(upXY, -upXY, Math.sqrt(3) / 2);
		const reflection = new Matrix4().makeScale(1, -1, 1);
		const billboardQuaternion = new Quaternion().setFromRotationMatrix(
			reflection
				.clone()
				.multiply(new Matrix4().makeRotationFromQuaternion(camera.quaternion))
				.multiply(reflection),
		);

		const view = {
			x: screen.width / 2,
			y: screen.height / 2,
			scale: 1,
		};
		const target = new Vector3();
		const updateViewFx = Effect.sync(() => {
			const halfWidth = screen.width / (2 * view.scale),
				halfHeight = screen.height / (2 * view.scale);
			camera.left = -halfWidth;
			camera.right = halfWidth;
			camera.top = halfHeight;
			camera.bottom = -halfHeight;
			target
				.copy(right)
				.multiplyScalar((screen.width / 2 - view.x) / view.scale)
				.addScaledVector(up, (view.y - screen.height / 2) / view.scale);
			camera.position.copy(target).addScaledVector(direction, 65536);
			camera.lookAt(target);
			camera.updateProjectionMatrix();
			camera.updateMatrixWorld();
		});
		yield* updateViewFx;
		const atmosphereFog = yield* Effect.acquireRelease(
			createAtmosphereFogFx({
				renderer,
				scene,
				view,
				screen,
			}),
			(owner) => owner.closeFx,
		);
		const scenePass = pass(scene, camera, {
			stencilBuffer: true,
		});
		const surfaceLayers = new Layers();
		surfaceLayers.enable(2);
		scenePass.setLayers(surfaceLayers);
		const color = scenePass.getTextureNode("output");
		const backgroundPass = pass(backgroundScene, camera, {
			depthBuffer: false,
		});
		const backgroundColor = backgroundPass.getTextureNode("output");
		const atmosphereBloom = yield* Effect.acquireRelease(
			createAtmosphereBloomFx(color),
			(owner) => owner.closeFx,
		);
		const opticalPass = pass(scene, camera, {
			depthBuffer: false,
		});
		const opticalLayers = new Layers();
		opticalLayers.set(1);
		opticalPass.setLayers(opticalLayers);
		const optics = opticalPass.getTextureNode("output");

		// Transparent Detail PNGs need coverage for optical energy outside the base Artwork.
		// Opaque Boards retain alpha one and their additive RGB composition unchanged.
		const opticalCoverage = optics.r.max(optics.g).max(optics.b).clamp(0, 1);
		const outputAlpha = color.a
			.add(backgroundColor.a.mul(color.a.oneMinus()))
			.add(optics.a.mul(color.a.oneMinus()).mul(backgroundColor.a.oneMinus()))
			.max(opticalCoverage);

		const plainPipeline = new RenderPipeline(renderer);
		const bloomPipeline = new RenderPipeline(renderer);
		const backgroundThroughWorld = backgroundColor.rgb.mul(color.a.oneMinus());
		for (const [pipeline, world] of [
			[
				plainPipeline,
				color,
			],
			[
				bloomPipeline,
				atmosphereBloom.node,
			],
		] as const) {
			pipeline.outputNode = vec4(
				world.rgb.add(backgroundThroughWorld).mul(optics.a.oneMinus()).add(optics.rgb),
				outputAlpha,
			);
		}

		yield* Effect.addFinalizer(() =>
			Effect.sync(() => plainPipeline.dispose()).pipe(
				Effect.ensuring(Effect.sync(() => bloomPipeline.dispose())),
				Effect.ensuring(Effect.sync(() => scenePass.dispose())),
				Effect.ensuring(Effect.sync(() => backgroundPass.dispose())),
				Effect.ensuring(Effect.sync(() => opticalPass.dispose())),
				Effect.ensuring(Effect.sync(() => stage.clear())),
			),
		);

		const loadingOwners = new Set<object>();
		const frames = yield* Effect.acquireRelease(
			createDemandFrameLoopFx({
				reportCriticalFailureFn,
				isSuspendedFn: () => loadingOwners.size > 0,
				renderFn: () => {
					camera.layers.set(0);
					(atmosphereBloom.isEnabledFn() ? bloomPipeline : plainPipeline).render();
				},
			}),
			(frames) => frames.closeFx,
		);
		const failNativeFn = (cause: unknown) => {
			if (closed) return;
			runSyncFn(frames.closeFx);
			reportCriticalFailureFn(cause);
		};
		renderer.onError = failNativeFn;
		renderer.onDeviceLost = failNativeFn;

		const resizeListeners = new Set<() => void>();
		yield* Effect.addFinalizer(() => Effect.sync(() => resizeListeners.clear()));
		const resizeFn = () => {
			if (closed) return;
			const width = Math.max(1, host.clientWidth),
				height = Math.max(1, host.clientHeight);
			if (width === screen.width && height === screen.height) return;
			screen.width = width;
			screen.height = height;
			renderer.setPixelRatio(1);
			renderer.setSize(width, height, false);
			runSyncFn(updateViewFx);
			for (const listenerFn of resizeListeners) listenerFn();
			runSyncFn(frames.invalidateFx);
		};
		const observer = yield* Effect.acquireRelease(
			Effect.sync(() =>
				typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(resizeFn),
			),
			(observer) => Effect.sync(() => observer?.disconnect()),
		);
		observer?.observe(host);
		yield* Effect.acquireRelease(
			Effect.sync(() => window.addEventListener("resize", resizeFn)),
			() => Effect.sync(() => window.removeEventListener("resize", resizeFn)),
		);
		yield* frames.invalidateFx;
		return {
			canvas,
			renderer,
			screen,
			scene,
			backgroundScene,
			stage,
			camera,
			billboardQuaternion,
			view,
			updateViewFx,
			frames,
			prepareRenderingFx: Effect.gen(function* () {
				if (closed) return;
				camera.layers.set(0);
				// Native compilation borrows pass targets and textures until it settles. Close must join it.
				yield* Effect.tryPromise({
					try: async () => {
						const target = renderer.getRenderTarget();
						const mrt = renderer.getMRT();
						const contextNode = renderer.contextNode;
						const stencil = renderer.stencil;
						try {
							// Three precompiles with renderer stencil state, while draws use the pass target.
							renderer.stencil = scenePass.renderTarget.stencilBuffer;
							await scenePass.compileAsync(renderer);
						} finally {
							renderer.stencil = stencil;
							renderer.setRenderTarget(target);
							renderer.setMRT(mrt);
							renderer.contextNode = contextNode;
						}
					},
					catch: (cause) => cause,
				}).pipe(Effect.uninterruptible);
			}),
			setRenderingSuspendedFx: (suspended: boolean, owner: object) =>
				Effect.gen(function* () {
					if (closed) return;
					if (loadingOwners.has(owner) === suspended) return;
					if (suspended) loadingOwners.add(owner);
					else loadingOwners.delete(owner);
					if (loadingOwners.size === 0) yield* frames.invalidateFx;
				}),
			atmosphereBloom,
			atmosphereFog,
			closeFx,
			projectFn: ({ x, y, z = 0 }) => ({
				x: view.x + (x - y) * rightX * view.scale,
				y: view.y - ((x + y) * upXY + (z * Math.sqrt(3)) / 2) * view.scale,
			}),
			unprojectFn: ({ x, y }) => {
				const horizontal = (x - view.x) / view.scale,
					vertical = (y - view.y) / view.scale;
				return {
					x: horizontal * rightX + vertical * Math.SQRT2,
					y: -horizontal * rightX + vertical * Math.SQRT2,
				};
			},
			readProjectedBoundsFn: ({ width, height }) => ({
				x: -height * rightX,
				y: 0,
				width: (width + height) * rightX,
				height: -(width + height) * upXY,
			}),
			// The canvas lives only under translate and positive scale transforms, so its client rectangle maps pixels directly.
			readCanvasPointFn: (clientX, clientY) => {
				const bounds = canvas.getBoundingClientRect();
				if (bounds.width <= 0 || bounds.height <= 0) return null;
				return {
					x: ((clientX - bounds.left) * screen.width) / bounds.width,
					y: ((clientY - bounds.top) * screen.height) / bounds.height,
				};
			},
			addResizeListenerFx: (listenerFn) =>
				Effect.sync(() => {
					if (closed) return () => {};
					resizeListeners.add(listenerFn);
					return () => resizeListeners.delete(listenerFn);
				}),
		} satisfies SceneApplication;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
