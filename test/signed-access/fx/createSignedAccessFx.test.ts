import { Clock, Deferred, Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";

it.effect("shares renewal after suspend while retaining warm access and exact batch pairing", () =>
	Effect.gen(function* () {
		const clock = yield* Clock.Clock;
		let requests = 0;
		const access = yield* createSignedAccessFx({
			keyFn: (key: string) => key,
			acquireFx: (keys) =>
				Effect.gen(function* () {
					requests += 1;
					const now = yield* clock.currentTimeMillis;
					return keys.map((key) => ({
						key,
						expiresAt: Math.floor(now / 1000) + 3600,
					}));
				}),
		});
		const first = yield* access.readAllFx([
			"a",
			"b",
		]);
		yield* TestClock.adjust(3_300_000);
		expect(yield* access.readFx("b")).toBe(first[1]);
		expect(requests).toBe(1);
		yield* TestClock.adjust(600_000);
		const resumed = yield* Effect.all(
			[
				access.readFx("a"),
				access.readFx("a"),
			],
			{
				concurrency: "unbounded",
			},
		);
		expect(requests).toBe(2);
		expect(resumed[0]).toBe(resumed[1]);
		expect(resumed[0].expiresAt).toBe(7500);
	}),
);

it.effect(
	"an old late read failure joins its successor and later expirations renew again without replaying writes",
	() =>
		Effect.gen(function* () {
			const clock = yield* Clock.Clock;
			let requests = 0;
			const access = yield* createSignedAccessFx({
				keyFn: (key: string) => key,
				acquireFx: (keys) =>
					Effect.gen(function* () {
						requests += 1;
						const now = yield* clock.currentTimeMillis;
						return keys.map((key) => ({
							key,
							expiresAt: Math.floor(now / 1000) + 3600,
						}));
					}),
			});
			const failed = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			let attempts = 0;
			const reading = yield* access
				.useFx(
					"a",
					(grant) =>
						Effect.gen(function* () {
							attempts += 1;
							if (attempts === 1) {
								yield* Deferred.succeed(failed, undefined);
								yield* Deferred.await(release);
								return yield* Effect.fail("expired");
							}
							return grant;
						}),
					{
						retryRead: true,
					},
				)
				.pipe(Effect.forkChild);
			yield* Deferred.await(failed);
			yield* TestClock.adjust(3_600_001);
			const successor = yield* access.readFx("a");
			yield* Deferred.succeed(release, undefined);
			expect(yield* Fiber.join(reading)).toBe(successor);
			expect(requests).toBe(2);
			let reads = 0;
			yield* access.useFx(
				"a",
				() =>
					Effect.gen(function* () {
						reads += 1;
						if (reads < 3) {
							yield* TestClock.adjust(3_600_001);
							return yield* Effect.fail("expired");
						}
						return "loaded";
					}),
				{
					retryRead: true,
				},
			);
			expect(reads).toBe(3);
			expect(requests).toBe(4);
			let writes = 0;
			const write = yield* Effect.result(
				access.useFx("a", () =>
					Effect.gen(function* () {
						writes += 1;
						yield* TestClock.adjust(3_600_001);
						return yield* Effect.fail("denied");
					}),
				),
			);
			expect(write._tag).toBe("Failure");
			expect(writes).toBe(1);
			expect(requests).toBe(4);
		}),
);

it.effect("a rejected unchanged grant cannot create a renewal loop", () =>
	Effect.gen(function* () {
		let requests = 0;
		const access = yield* createSignedAccessFx({
			keyFn: (key: string) => key,
			acquireFx: (keys) =>
				Effect.sync(() => {
					requests += 1;
					return keys.map((key) => ({
						key,
						expiresAt: 3600,
					}));
				}),
		});
		let attempts = 0;
		const result = yield* Effect.result(
			access.useFx(
				"a",
				() =>
					Effect.gen(function* () {
						attempts += 1;
						yield* TestClock.adjust(3_600_001);
						return yield* Effect.fail("rejected");
					}),
				{
					retryRead: true,
				},
			),
		);
		expect(result._tag).toBe("Failure");
		expect(requests).toBe(2);
		expect(attempts).toBe(1);
	}),
);

it.effect(
	"a signing response delayed past expiry is renewed before a non-replayable transfer starts",
	() =>
		Effect.gen(function* () {
			const clock = yield* Clock.Clock;
			let requests = 0,
				writes = 0;
			const access = yield* createSignedAccessFx({
				keyFn: (key: string) => key,
				acquireFx: (keys) =>
					Effect.gen(function* () {
						requests += 1;
						const issuedAt = yield* clock.currentTimeMillis;
						const grants = keys.map(() => ({
							expiresAt: Math.floor(issuedAt / 1000) + 3600,
						}));
						if (requests === 1) yield* TestClock.adjust(3_600_001);
						return grants;
					}),
			});
			yield* access.useFx("save", (grant) =>
				Effect.gen(function* () {
					writes += 1;
					const now = yield* clock.currentTimeMillis;
					expect(grant.expiresAt * 1000).toBeGreaterThan(now + 120_000);
				}),
			);
			expect(requests).toBe(2);
			expect(writes).toBe(1);
		}),
);

it.effect(
	"seeded access and foreign consumer fibers share the owner's clock through suspension",
	() =>
		Effect.gen(function* () {
			const clock = yield* Clock.Clock;
			let requests = 0;
			const access = yield* createSignedAccessFx({
				keyFn: (key: string) => key,
				acquireFx: (keys) =>
					Effect.gen(function* () {
						requests += 1;
						const now = yield* clock.currentTimeMillis;
						return keys.map(() => ({
							expiresAt: Math.floor(now / 1000) + 3600,
						}));
					}),
			});
			yield* access.seedFx("media", {
				expiresAt: 3600,
			});
			const consumeFn = () => Effect.runPromise(access.useFx("media", Effect.succeed));
			expect((yield* Effect.promise(consumeFn)).expiresAt).toBe(3600);
			expect(requests).toBe(0);
			yield* TestClock.adjust(3_600_001);
			expect((yield* Effect.promise(consumeFn)).expiresAt).toBe(7200);
			expect(requests).toBe(1);
		}),
);
