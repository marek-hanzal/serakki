import { Effect } from "effect";

const maxDiscoveryFrames = 3;

/** Lets the currently entering route finish its native transition before CPU-heavy action work starts. */
export const waitForActiveViewTransitionFx = Effect.fn("waitForActiveViewTransitionFx")(() =>
	Effect.callback<void>((resumeFn) => {
		if (
			document.visibilityState === "hidden" ||
			typeof window.requestAnimationFrame !== "function" ||
			typeof document.startViewTransition !== "function" ||
			!("activeViewTransition" in document)
		) {
			resumeFn(Effect.void);
			return;
		}
		let frameId: number | undefined;
		let remainingFrames = maxDiscoveryFrames;
		let settled = false;
		const cleanupFn = () => {
			settled = true;
			document.removeEventListener("visibilitychange", onVisibilityChangeFn);
			if (frameId !== undefined) window.cancelAnimationFrame(frameId);
		};
		const completeFn = () => {
			if (settled) return;
			cleanupFn();
			resumeFn(Effect.void);
		};
		const onVisibilityChangeFn = () => {
			// Hidden Chromium can suspend both discovery frames and transition presentation.
			if (document.visibilityState === "hidden") completeFn();
		};
		const onFrameFn = () => {
			frameId = undefined;
			const transition = document.activeViewTransition;
			if (transition !== null) {
				void transition.finished.then(completeFn, completeFn);
				return;
			}
			remainingFrames -= 1;
			if (remainingFrames === 0) {
				completeFn();
				return;
			}
			frameId = window.requestAnimationFrame(onFrameFn);
		};
		document.addEventListener("visibilitychange", onVisibilityChangeFn);
		frameId = window.requestAnimationFrame(onFrameFn);
		return Effect.sync(cleanupFn);
	}),
);
