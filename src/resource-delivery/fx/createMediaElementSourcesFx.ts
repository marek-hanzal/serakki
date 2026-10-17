import { Cause, Effect, Exit } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

interface Source {
	readonly controller: AbortController;
	playing: boolean;
	position: number;
	revision: symbol;
}

/** Owns native streaming reads through later Range failures, replacement and disposal. */
export const createMediaElementSourcesFx = Effect.fn("createMediaElementSourcesFx")(function* () {
	const context = yield* Effect.context<never>();
	const runPromiseExitFn = Effect.runPromiseExitWith(context);
	const sources = new Map<HTMLMediaElement, Source>();
	let closed = false;
	const clearFn = (element: HTMLMediaElement) => {
		const source = sources.get(element);
		sources.delete(element);
		source?.controller.abort();
	};
	const loadFn = (
		element: HTMLMediaElement,
		url: MediaUrl,
		onFailureFn: () => void,
	): Promise<void> => {
		if (closed) return Promise.reject(new Error("Media sources are closed."));
		clearFn(element);
		const source: Source = {
			controller: new AbortController(),
			playing: false,
			position: 0,
			revision: Symbol(),
		};
		sources.set(element, source);
		let first = true;
		let assigned = false;
		return new Promise<void>((resolve, reject) => {
			const loadFx = useMediaUrlFx(url, (actualUrl) =>
				Effect.tryPromise(
					(signal) =>
						new Promise<void>((_resolve, rejectRead) => {
							let active = true;
							const cleanupFn = () => {
								active = false;
								element.removeEventListener("error", failedFn);
								element.removeEventListener("loadedmetadata", loadedFn);
								signal.removeEventListener("abort", abortedFn);
							};
							const failedFn = () => {
								if (!active) return;
								source.position = element.currentTime;
								// Source failure can reject native play after error listeners start renewal.
								source.revision = Symbol();
								cleanupFn();
								rejectRead(new Error("Native media read failed."));
							};
							const abortedFn = () => {
								cleanupFn();
								rejectRead(new Error("Native media read interrupted."));
							};
							const loadedFn = () => {
								if (first) return;
								element.currentTime = source.position;
								if (source.playing) {
									const revision = source.revision;
									void element.play().catch(() => {
										if (
											active &&
											source.playing &&
											source.revision === revision
										)
											failedFn();
									});
								}
							};
							element.addEventListener("error", failedFn);
							signal.addEventListener("abort", abortedFn, {
								once: true,
							});
							if (!first)
								element.addEventListener("loadedmetadata", loadedFn, {
									once: true,
								});
							// Changing src already invokes native load and can abort pending play promises.
							source.revision = Symbol();
							element.src = actualUrl;
							element.load();
							if (first) {
								first = false;
								assigned = true;
								resolve();
							}
						}),
				),
			);
			void runPromiseExitFn(loadFx, {
				signal: source.controller.signal,
			}).then((exit) => {
				if (Exit.isSuccess(exit)) return;
				if (!assigned) reject(new Error("Media source acquisition failed."));
				if (sources.get(element) === source && !Cause.hasInterrupts(exit.cause))
					onFailureFn();
			});
		});
	};
	return {
		loadFn,
		clearFn,
		readPlayingIntentFn: (element: HTMLMediaElement) => sources.get(element)?.playing === true,
		readPlayRevisionFn: (element: HTMLMediaElement) => sources.get(element)?.revision,
		seekFn: (element: HTMLMediaElement, position: number) => {
			const source = sources.get(element);
			if (source !== undefined) source.position = position;
			element.currentTime = position;
		},
		playFn: (element: HTMLMediaElement) => {
			const source = sources.get(element);
			if (source !== undefined) {
				source.playing = true;
				source.revision = Symbol();
				// The failed source is still attached while access renews; metadata will resume this intent.
				if (element.error) return Promise.resolve();
			}
			return element.play();
		},
		pauseFn: (element: HTMLMediaElement) => {
			const source = sources.get(element);
			if (source !== undefined) {
				source.playing = false;
				source.revision = Symbol();
			}
			element.pause();
		},
		closeFx: Effect.sync(() => {
			closed = true;
			for (const element of sources.keys()) clearFn(element);
		}),
	};
});
