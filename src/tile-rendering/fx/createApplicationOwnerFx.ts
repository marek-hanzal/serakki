import { Effect, Exit, Scope } from "effect";
import { Application, Ticker } from "pixi.js";

import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import { readGraphicsBackendFx } from "~/tile-rendering/fx/readGraphicsBackendFx";
import { createDemandFrameLoopFx } from "~/tile-rendering/fx/createDemandFrameLoopFx";
import { readCanvasPointFx } from "~/tile-rendering/fx/readCanvasPointFx";

export namespace createApplicationOwnerFx {
	export interface Props {
		readonly host: HTMLElement;
		readonly reportCriticalFailureFn: (cause: unknown) => void;
	}
}

const maximumResolution = 2;
const hostGenerations = new WeakMap<HTMLElement, number>();

/**
 * Acquires one explicitly rendered Pixi application and its complete DOM/resize lifecycle.
 *
 * Serakki keeps both Pixi tickers stopped: Motion drives interpolation and every visual writer
 * invalidates the local demand frame owner. Closing this owner is therefore the terminal scene
 * boundary and must happen only after children release their display objects and listeners.
 */
export const createApplicationOwnerFx = Effect.fn("createApplicationOwnerFx")(function* ({
	host,
	reportCriticalFailureFn,
}: createApplicationOwnerFx.Props) {
	const scope = yield* Scope.make();
	let closed = false;
	let initialized = false;
	// Cache Exit as a value: interrupted cleanup Causes must settle later callers identically too.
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
		const context = yield* Effect.context<never>();
		const runSyncFn = Effect.runSyncWith(context);
		const backend = yield* readGraphicsBackendFx();
		if (backend === undefined)
			return yield* Effect.fail(new Error("Graphics support is unavailable."));
		const app = yield* Effect.acquireRelease(
			Effect.sync(() => {
				// Own Pixi's process scheduler policy before init can add listeners.
				Ticker.system.autoStart = false;
				Ticker.system.stop();
				return new Application();
			}),
			(app) =>
				Effect.sync(() => {
					app.destroy(
						{
							removeView: true,
						},
						{
							children: true,
							context: true,
						},
					);
				}).pipe(
					Effect.catchCause((cause) =>
						// Failed native init may leave no renderer for destroy; retain its acquisition failure.
						initialized ? Effect.failCause(cause) : Effect.void,
					),
				),
		);
		const hostGeneration = (hostGenerations.get(host) ?? 0) + 1;
		hostGenerations.set(host, hostGeneration);
		// Pixi cannot cancel init. Join its settlement and record successful allocation before
		// interruption can trigger rollback, otherwise destroy may race late GPU allocation.
		yield* Effect.tryPromise({
			try: () =>
				app.init({
					antialias: true,
					autoDensity: true,
					autoStart: false,
					backgroundAlpha: 0,
					height: Math.max(1, host.clientHeight),
					powerPreference: "high-performance",
					preference: [
						backend,
					],
					preferWebGLVersion: 2,
					resolution: Math.min(maximumResolution, window.devicePixelRatio || 1),
					sharedTicker: false,
					width: Math.max(1, host.clientWidth),
				}),
			catch: (cause) => cause,
		}).pipe(
			Effect.tap(() =>
				Effect.sync(() => {
					initialized = true;
				}),
			),
			Effect.uninterruptible,
		);
		if (
			(backend === "webgl" &&
				(!("gl" in app.renderer) ||
					app.renderer.context.webGLVersion !== 2 ||
					!app.renderer.gl.getExtension("EXT_color_buffer_float"))) ||
			(backend === "webgpu" && !("gpu" in app.renderer))
		)
			return yield* Effect.fail(
				new Error("The selected graphics backend cannot render the Board lighting."),
			);
		app.ticker.stop();
		Ticker.system.autoStart = false;
		Ticker.system.stop();
		if (hostGenerations.get(host) !== hostGeneration) {
			return yield* Effect.fail(
				new Error("A newer Pixi application already owns this host."),
			);
		}
		app.canvas.dataset.ui = "PixiCanvas";
		app.canvas.className = "block size-full touch-none";
		host.replaceChildren(app.canvas);
		const readCanvasPointFn = (clientX: number, clientY: number) =>
			runSyncFn(
				readCanvasPointFx({
					canvas: app.canvas,
					width: app.screen.width,
					height: app.screen.height,
					clientX,
					clientY,
				}),
			);
		app.renderer.events.mapPositionToPoint = (point, clientX, clientY) => {
			const mapped = readCanvasPointFn(clientX, clientY);
			point.x = mapped?.x ?? Number.NaN;
			point.y = mapped?.y ?? Number.NaN;
		};

		const frames = yield* Effect.acquireRelease(
			createDemandFrameLoopFx({
				reportCriticalFailureFn,
				renderFn: () => app.render(),
			}),
			(frames) => frames.closeFx,
		);
		const resizeListeners = new Set<() => void>();
		yield* Effect.addFinalizer(() => Effect.sync(() => resizeListeners.clear()));
		const resizeFn = () => {
			if (closed) return;
			const width = Math.max(1, host.clientWidth);
			const height = Math.max(1, host.clientHeight);
			if (app.screen.width === width && app.screen.height === height) return;
			app.renderer.resize(
				width,
				height,
				Math.min(maximumResolution, window.devicePixelRatio || 1),
			);
			for (const listenerFn of resizeListeners) listenerFn();
			runSyncFn(frames.invalidateFx);
		};
		const resizeObserver = yield* Effect.acquireRelease(
			Effect.sync(() =>
				typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resizeFn),
			),
			(observer) => Effect.sync(() => observer?.disconnect()),
		);
		resizeObserver?.observe(host);
		yield* Effect.acquireRelease(
			Effect.sync(() => window.addEventListener("resize", resizeFn)),
			() => Effect.sync(() => window.removeEventListener("resize", resizeFn)),
		);
		yield* frames.invalidateFx;

		return {
			app,
			stage: app.stage,
			frames,
			readCanvasPointFn,
			addResizeListenerFx: (listenerFn) =>
				Effect.sync(() => {
					if (closed) return () => {};
					resizeListeners.add(listenerFn);
					return () => resizeListeners.delete(listenerFn);
				}),
			closeFx,
		} satisfies PixiApplicationOwner;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
