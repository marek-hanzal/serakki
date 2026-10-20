import { Cache, Cause, Clock, Effect, Exit, Option, Semaphore } from "effect";

/** Covers the full ninety-second read retry budget plus transfer admission slack. */
const renewalMarginMs = 120_000;

export namespace createSignedAccessFx {
	export interface UseOptions<Access> {
		readonly access?: Access;
		/** Only a read may be replayed after a rejected/expired grant. */
		readonly retryRead?: boolean;
	}
	export interface Output<Input, Access> {
		readonly seedFx: (input: Input, access: Access) => Effect.Effect<void, unknown>;
		readonly readFx: (input: Input) => Effect.Effect<Access, unknown>;
		readonly readAllFx: (inputs: readonly Input[]) => Effect.Effect<readonly Access[], unknown>;
		readonly useFx: <A, E, R>(
			input: Input,
			consumeFx: (access: Access) => Effect.Effect<A, E, R>,
			options?: UseOptions<Access>,
		) => Effect.Effect<A, unknown, R>;
	}
	export interface Props<
		Input,
		Access extends {
			readonly expiresAt: number;
		},
	> {
		readonly keyFn: (input: Input) => string | undefined;
		readonly acquireFx: (inputs: readonly Input[]) => Effect.Effect<readonly Access[], unknown>;
		readonly readyFx?: Effect.Effect<void, unknown>;
	}
}

/** One owner shares acquisition, server-clock expiry and transfer-time renewal; values are grants, never data. */
export const createSignedAccessFx = Effect.fn("createSignedAccessFx")(function* <
	Input,
	Access extends {
		readonly expiresAt: number;
	},
>({ keyFn, acquireFx, readyFx = Effect.void }: createSignedAccessFx.Props<Input, Access>) {
	const clock = yield* Clock.Clock;
	const gate = yield* Semaphore.make(1);
	const cache = yield* Cache.makeWith(
		(
			_key: string,
		): Effect.Effect<
			{
				access: Access;
				timeToLiveMs: number;
			},
			unknown
		> => Effect.fail(new Error("Signed access is acquired as an explicit batch.")),
		{
			capacity: 256,
			timeToLive: (result) => (Exit.isSuccess(result) ? result.value.timeToLiveMs : 0),
		},
	);
	const cachedFx = (key: string) =>
		Cache.getOption(cache, key).pipe(Effect.provideService(Clock.Clock, clock));
	const retainFx = (key: string, access: Access) =>
		Effect.gen(function* () {
			const current = Option.getOrUndefined(yield* cachedFx(key))?.access;
			if (current !== undefined && current.expiresAt >= access.expiresAt) return current;
			const now = yield* clock.currentTimeMillis;
			yield* Cache.set(cache, key, {
				access,
				timeToLiveMs: Math.max(0, access.expiresAt * 1000 - now - renewalMarginMs),
			}).pipe(Effect.provideService(Clock.Clock, clock));
			return access;
		});
	const readAllFx = (inputs: readonly Input[]) =>
		gate.withPermits(1)(
			Effect.gen(function* () {
				yield* readyFx;
				const entries = yield* Effect.forEach(inputs, (input) =>
					Effect.gen(function* () {
						const key = keyFn(input);
						const cached = key === undefined ? Option.none() : yield* cachedFx(key);
						return {
							input,
							key,
							access: Option.getOrUndefined(cached)?.access,
						};
					}),
				);
				const missing = entries.filter(({ access }) => access === undefined);
				if (missing.length > 0) {
					const accesses = yield* acquireFx(missing.map(({ input }) => input));
					if (accesses.length !== missing.length)
						return yield* Effect.fail(new Error("Missing signed access."));
					for (const [index, entry] of missing.entries()) {
						entry.access = accesses[index];
						if (entry.key !== undefined)
							entry.access = yield* retainFx(entry.key, accesses[index]);
					}
				}
				return yield* Effect.try(() =>
					entries.map(({ access }) => {
						if (access === undefined) throw new Error("Missing signed access.");
						return access;
					}),
				);
			}),
		);
	const readFx = (input: Input) =>
		readAllFx([
			input,
		]).pipe(Effect.map(([access]) => access));
	const admitFx = (input: Input, access: Access) =>
		Effect.gen(function* () {
			yield* readyFx;
			const now = yield* clock.currentTimeMillis;
			if (access.expiresAt * 1000 > now + renewalMarginMs) return access;
			const renewed = yield* readFx(input);
			yield* readyFx;
			const admittedAt = yield* clock.currentTimeMillis;
			if (renewed.expiresAt * 1000 <= admittedAt + renewalMarginMs)
				return yield* Effect.fail(
					new Error("Signed access expires before transfer admission."),
				);
			return renewed;
		});
	const useFx = <A, E, R>(
		input: Input,
		consumeFx: (access: Access) => Effect.Effect<A, E, R>,
		options: createSignedAccessFx.UseOptions<Access> = {},
	) =>
		Effect.gen(function* () {
			let access = options.access ?? (yield* readFx(input));
			while (true) {
				access = yield* admitFx(input, access);
				const exit = yield* Effect.exit(consumeFx(access));
				if (Exit.isSuccess(exit)) return exit.value;
				if (
					!options.retryRead ||
					Cause.hasInterrupts(exit.cause) ||
					Cause.hasDies(exit.cause)
				)
					return yield* Effect.failCause(exit.cause);
				const now = yield* clock.currentTimeMillis;
				if (access.expiresAt * 1000 > now + renewalMarginMs)
					return yield* Effect.failCause(exit.cause);
				const key = keyFn(input);
				// A late rejection cannot retire the successor obtained by another reader.
				if (key !== undefined)
					yield* gate.withPermits(1)(
						Effect.gen(function* () {
							const current = Option.getOrUndefined(yield* cachedFx(key))?.access;
							if (current === access) yield* Cache.invalidate(cache, key);
						}),
					);
				const renewed = yield* readFx(input);
				// Retry a read only with a later lease; a rejected unchanged grant cannot create a hot loop.
				if (renewed.expiresAt <= access.expiresAt)
					return yield* Effect.failCause(exit.cause);
				access = renewed;
			}
		});

	const seedFx = (input: Input, access: Access) =>
		gate.withPermits(1)(
			Effect.gen(function* () {
				const key = keyFn(input);
				if (key !== undefined) yield* retainFx(key, access);
			}),
		);

	return {
		seedFx,
		readFx,
		readAllFx,
		useFx,
	} satisfies createSignedAccessFx.Output<Input, Access>;
});
