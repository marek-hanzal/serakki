import { Clock, Effect } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";
import type { AudioStub } from "./AudioStub";

export const signedSourceFn = (delayedRequest = 2) => {
	let nowMs = 1_000_000;
	let requests = 0;
	let interrupted = false;
	let releaseFn: () => void = () => undefined;
	const release = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const clock = Effect.runSync(Clock.Clock);
	const access = Effect.runSync(
		createSignedAccessFx({
			keyFn: (key: string) => key,
			acquireFx: (keys) =>
				Effect.gen(function* () {
					requests += 1;
					if (requests === delayedRequest)
						yield* Effect.promise(() => release).pipe(
							Effect.onInterrupt(() =>
								Effect.sync(() => {
									interrupted = true;
								}),
							),
						);
					return keys.map(() => ({
						expiresAt: Math.floor(nowMs / 1000) + 3600,
						url: `https://cdn.test/account/track-${requests}.ogg`,
					}));
				}),
		}).pipe(
			Effect.provideService(Clock.Clock, {
				currentTimeMillis: Effect.sync(() => nowMs),
				currentTimeMillisUnsafe: () => nowMs,
				currentTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
				currentTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
				monotonicTimeNanos: clock.monotonicTimeNanos,
				monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
				sleep: (duration) => clock.sleep(duration),
			}),
		),
	);
	const url: MediaUrl = {
		key: "account:preview-project:track@1",
		useFx: (consumeFx) =>
			access.useFx("account", (grant) => consumeFx(grant.url), {
				retryRead: true,
			}),
	};
	return {
		url,
		releaseFn,
		expireFn: () => {
			nowMs += 3_600_001;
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
