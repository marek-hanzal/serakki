import { Effect } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { AudioStub } from "./AudioStub";

export const signedSourceFn = (delayedRequest = 2) => {
	let stale = true;
	let current = "";
	let requests = 0;
	let interrupted = false;
	let releaseFn: () => void = () => undefined;
	const release = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const url: MediaUrl = {
		key: "preview-project:track@1",
		useFx: (consumeFx) =>
			Effect.gen(function* () {
				if (stale) {
					requests += 1;
					if (requests === delayedRequest)
						yield* Effect.promise(() => release).pipe(
							Effect.onInterrupt(() =>
								Effect.sync(() => {
									interrupted = true;
								}),
							),
						);
					current = `https://cdn.test/account/track-${requests}.ogg`;
					stale = false;
				}
				return yield* consumeFx(current);
			}).pipe(
				Effect.retry({
					times: 2,
					while: () => stale,
				}),
			),
	};
	return {
		url,
		releaseFn,
		expireFn: () => {
			stale = true;
		},
		requestsFn: () => requests,
		interruptedFn: () => interrupted,
	};
};

export const failReadFn = (audio: AudioStub) => {
	audio.error = {
		code: 2,
		message: "Expired source.",
	};
	audio.dispatchEvent(new Event("error"));
};
