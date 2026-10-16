import { Clock, Duration, Effect, Schedule } from "effect";

const readRetryAfterMsFn = (header: string | null, now: number): number | undefined => {
	if (header === null) return undefined;
	const value = header.trim();
	if (/^\d+$/.test(value)) return Number(value) * 1_000;
	// Date.parse also accepts bare numbers, which are not HTTP dates or delay-seconds.
	const date = /[a-z]/i.test(value) ? Date.parse(value) : Number.NaN;
	return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
};

/** Only callers that own a replayable read or signing request may use this fetch adapter. */
export const createRateLimitRetryFetchFx = Effect.fn("createRateLimitRetryFetchFx")(function* (
	fetchFn: typeof fetch,
) {
	const clock = yield* Clock.Clock;
	const readFetchFn: typeof fetch = async (input, init) => {
		const signal = AbortSignal.any([
			...(init?.signal
				? [
						init.signal,
					]
				: []),
			...(input instanceof Request
				? [
						input.signal,
					]
				: []),
		]);
		const requestFx = Effect.gen(function* () {
			// The account budget can reject until its one-minute window renews.
			const until = (yield* Clock.currentTimeMillis) + 90_000;
			return yield* Effect.tryPromise({
				try: (attemptSignal) =>
					fetchFn(input instanceof Request ? input.clone() : input, {
						...init,
						// The caller still owns streamed response bodies after this attempt settles.
						signal: AbortSignal.any([
							signal,
							attemptSignal,
						]),
					}),
				catch: (cause) => cause,
			}).pipe(
				Effect.flatMap((response) =>
					response.status === 429 ? Effect.fail(response) : Effect.succeed(response),
				),
				Effect.retry({
					while: (cause) => cause instanceof Response && cause.status === 429,
					schedule: Schedule.exponential(1_000).pipe(
						Schedule.upTo({
							times: 3,
						}),
						Schedule.setInputType<unknown>(),
						Schedule.modifyDelay(({ input: cause, duration, now }) =>
							Effect.gen(function* () {
								if (!(cause instanceof Response)) return yield* Effect.fail(cause);
								const delay = Math.max(
									Duration.toMillis(duration),
									readRetryAfterMsFn(cause.headers.get("Retry-After"), now) ?? 0,
								);
								// A long provider cooldown stays a rejection; never retry before it expires.
								if (now + delay > until) return yield* Effect.fail(cause);
								yield* Effect.tryPromise(
									() => cause.body?.cancel() ?? Promise.resolve(),
								).pipe(Effect.ignore);
								return delay;
							}),
						),
					),
				}),
				// Preserve fetch's HTTP response contract after the bounded retry policy settles.
				Effect.catch((cause) =>
					cause instanceof Response && cause.status === 429
						? Effect.succeed(cause)
						: Effect.fail(cause),
				),
			);
		});
		// Fetch is the SDK boundary; its retry clock belongs to the factory's Effect environment.
		const result = await Effect.runPromise(
			requestFx.pipe(Effect.provideService(Clock.Clock, clock), Effect.result),
			{
				signal,
			},
		);
		if (result._tag === "Failure") throw result.failure;
		return result.success;
	};
	return readFetchFn;
});
