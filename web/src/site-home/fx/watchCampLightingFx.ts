import { Clock, Effect } from "effect";

/** Each visible visit reads the injected clock immediately, then once per minute. */
export const watchCampLightingFx = Effect.fn("watchCampLightingFx")(function* ({
	onDaytimeFn,
}: {
	readonly onDaytimeFn: (daytime: boolean) => void;
}) {
	while (true) {
		const now = yield* Clock.currentTimeMillis;
		const hour = new Date(now).getHours();
		yield* Effect.sync(() => onDaytimeFn(hour >= 7 && hour < 17));
		yield* Effect.sleep(60_000);
	}
});
