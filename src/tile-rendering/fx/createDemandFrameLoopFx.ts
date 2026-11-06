import { Effect } from "effect";

import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

export namespace createDemandFrameLoopFx {
	export interface Props {
		readonly reportCriticalFailureFn: (cause: unknown) => void;
		readonly renderFn: () => void;
		readonly requestFrameFn?: (callbackFn: FrameRequestCallback) => number;
		readonly cancelFrameFn?: (handle: number) => void;
		readonly isSuspendedFn?: () => boolean;
	}
}

/** Creates one coalescing render owner that fully stops while the scene is idle. */
export const createDemandFrameLoopFx = Effect.fn("createDemandFrameLoopFx")(
	({
		reportCriticalFailureFn,
		renderFn,
		requestFrameFn = window.requestAnimationFrame.bind(window),
		cancelFrameFn = window.cancelAnimationFrame.bind(window),
		isSuspendedFn = () => false,
	}: createDemandFrameLoopFx.Props) =>
		Effect.sync((): DemandFrameLoop => {
			let closed = false;
			let dirty = false;
			let nextWorkId = 0;
			let failure:
				| {
						readonly cause: unknown;
				  }
				| undefined;
			let queuedFrame: number | null = null;
			let running = false;
			const afterRenderWork = new Map<number, () => void>();
			const beforeRenderListeners = new Map<number, () => void>();
			const scheduledWork = new Map<number, () => void>();

			const scheduleFn = () => {
				if (
					// biome-ignore lint/plugin/review-long-condition: Scheduling requires a visible document and an active, idle frame owner with no outstanding request.
					closed ||
					isSuspendedFn() ||
					failure !== undefined ||
					running ||
					document.hidden ||
					queuedFrame !== null
				)
					return;
				queuedFrame = requestFrameFn(() => runFrameFn("automatic"));
			};

			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One frame owns the ordered work, preparation, render and settlement boundary; each close guard prevents callbacks from outliving that owner.
			const runFrameFn = (mode: "automatic" | "prepare" | "flush") => {
				if (closed || failure !== undefined) return;
				queuedFrame = null;
				if (mode === "automatic" && isSuspendedFn()) return;
				running = true;
				try {
					const workIds = Array.from(scheduledWork.keys());
					for (const workId of workIds) {
						if (closed) return;
						const runFn = scheduledWork.get(workId);
						if (runFn === undefined) continue;
						scheduledWork.delete(workId);
						runFn();
					}
					if (closed) return;
					const renderRequested = dirty;
					dirty = false;
					if (renderRequested) {
						for (const listenerFn of beforeRenderListeners.values()) {
							if (closed) return;
							listenerFn();
						}
						if (closed) return;
						if (mode === "prepare") return;
						renderFn();
					}
					const afterRenderWorkIds = Array.from(afterRenderWork.keys());
					for (const workId of afterRenderWorkIds) {
						if (closed) return;
						const runFn = afterRenderWork.get(workId);
						if (runFn === undefined) continue;
						afterRenderWork.delete(workId);
						runFn();
					}
				} catch (cause) {
					failure = {
						cause,
					};
					dirty = false;
					afterRenderWork.clear();
					beforeRenderListeners.clear();
					scheduledWork.clear();
					reportCriticalFailureFn(cause);
				} finally {
					running = false;
				}
				if (dirty || scheduledWork.size > 0 || afterRenderWork.size > 0) scheduleFn();
			};
			const flushFn = (mode: "prepare" | "flush") => {
				if (closed) throw new Error("Cannot render a closed scene.");
				const previousFailure = failure;
				if (previousFailure !== undefined) throw previousFailure.cause;
				if (running) throw new Error("Cannot flush a scene during its owned frame.");
				if (queuedFrame !== null) {
					cancelFrameFn(queuedFrame);
					queuedFrame = null;
				}
				dirty = true;
				runFrameFn(mode);
				if (failure !== undefined) throw failure.cause;
				// biome-ignore lint/plugin/review-if-heavy-block: Preflight guards protect frame ownership, while the last two observe failure or closure caused by the frame itself.
				if (closed) throw new Error("Scene closed before its render completed.");
			};

			const onVisibilityChangeFn = () => {
				if (document.hidden) {
					if (queuedFrame !== null) {
						cancelFrameFn(queuedFrame);
						queuedFrame = null;
					}
					return;
				}
				dirty = true;
				scheduleFn();
			};
			document.addEventListener("visibilitychange", onVisibilityChangeFn);

			return {
				reportCriticalFailureFn,
				invalidateFx: Effect.sync(() => {
					if (closed || failure !== undefined) return;
					dirty = true;
					scheduleFn();
				}),
				prepareFx: Effect.sync(() => flushFn("prepare")),
				flushFx: Effect.sync(() => flushFn("flush")),
				scheduleFx: (workFn) =>
					Effect.sync(() => {
						if (closed || failure !== undefined) return () => {};
						const workId = ++nextWorkId;
						scheduledWork.set(workId, workFn);
						scheduleFn();
						return () => {
							scheduledWork.delete(workId);
						};
					}),
				addBeforeRenderListenerFx: (listenerFn) =>
					Effect.sync(() => {
						if (closed || failure !== undefined) return () => {};
						const listenerId = ++nextWorkId;
						beforeRenderListeners.set(listenerId, listenerFn);
						dirty = true;
						scheduleFn();
						return () => {
							beforeRenderListeners.delete(listenerId);
						};
					}),
				scheduleAfterRenderFx: (workFn) =>
					Effect.sync(() => {
						if (closed || failure !== undefined) return () => {};
						const workId = ++nextWorkId;
						afterRenderWork.set(workId, workFn);
						dirty = true;
						scheduleFn();
						return () => {
							afterRenderWork.delete(workId);
						};
					}),
				closeFx: Effect.sync(() => {
					if (closed) return;
					closed = true;
					dirty = false;
					afterRenderWork.clear();
					beforeRenderListeners.clear();
					scheduledWork.clear();
					document.removeEventListener("visibilitychange", onVisibilityChangeFn);
					if (queuedFrame !== null) {
						cancelFrameFn(queuedFrame);
						queuedFrame = null;
					}
				}),
			};
		}),
);
