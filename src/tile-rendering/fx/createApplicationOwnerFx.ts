import { Effect } from "effect";
import { Application, Ticker } from "pixi.js";

import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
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
export const createApplicationOwnerFx = Effect.fn("createApplicationOwnerFx")(
	({ host, reportCriticalFailureFn }: createApplicationOwnerFx.Props) => {
		// Native acquisition owns Pixi's process scheduler policy before init can add listeners.
		// Scene disposal never restores an idle auto-starting ticker.
		Ticker.system.autoStart = false;
		Ticker.system.stop();
		const app = new Application();
		const hostGeneration = (hostGenerations.get(host) ?? 0) + 1;
		hostGenerations.set(host, hostGeneration);
		let destroyed = false;
		const destroyApplicationFn = () => {
			if (destroyed) return;
			destroyed = true;
			try {
				app.destroy(
					{
						removeView: true,
					},
					{
						children: true,
						context: true,
					},
				);
			} catch {
				// Rollback is best-effort when initialization itself failed.
			}
		};

		return Effect.gen(function* () {
			const context = yield* Effect.context();
			const runSyncFn = Effect.runSyncWith(context);
			// Pixi cannot cancel init. Join its native settlement before interruption
			// can trigger rollback, otherwise destroy may run before late GPU allocation.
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
							"webgl",
							"webgpu",
						],
						resolution: Math.min(maximumResolution, window.devicePixelRatio || 1),
						sharedTicker: false,
						width: Math.max(1, host.clientWidth),
					}),
				catch: (cause) => cause,
			}).pipe(Effect.uninterruptible);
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

			const frames = yield* createDemandFrameLoopFx({
				reportCriticalFailureFn,
				renderFn: () => app.render(),
			});
			const resizeListeners = new Set<() => void>();
			const resizeFn = () => {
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
			const resizeObserver =
				typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resizeFn);
			resizeObserver?.observe(host);
			window.addEventListener("resize", resizeFn);
			yield* frames.invalidateFx;

			let closed = false;
			return {
				app,
				stage: app.stage,
				frames,
				readCanvasPointFn,
				addResizeListenerFx: (listenerFn) =>
					Effect.sync(() => {
						resizeListeners.add(listenerFn);
						return () => resizeListeners.delete(listenerFn);
					}),
				closeFx: Effect.gen(function* () {
					if (closed) return;
					closed = true;
					resizeObserver?.disconnect();
					window.removeEventListener("resize", resizeFn);
					resizeListeners.clear();
					yield* frames.closeFx;
					destroyApplicationFn();
				}),
			} satisfies PixiApplicationOwner;
		}).pipe(
			Effect.onError(() =>
				Effect.sync(() => {
					destroyApplicationFn();
				}),
			),
		);
	},
);
