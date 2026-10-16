import { it } from "@effect/vitest";
import { Clock, Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect, vi } from "vitest";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";

const url = "https://api.example.test/sign";

it.effect("retries both resolved and rejected 429 responses with the factory's Effect clock", () =>
	Effect.gen(function* () {
		const clock = yield* Clock.Clock;
		for (const rejects of [
			false,
			true,
		]) {
			const startedAt = clock.currentTimeMillisUnsafe();
			const times: number[] = [];
			const success = new Response("signed");
			const fetchFn = vi.fn<typeof fetch>(async () => {
				times.push(clock.currentTimeMillisUnsafe() - startedAt);
				if (times.length > 1) return success;
				const limited = new Response(null, {
					status: 429,
				});
				if (rejects) throw limited;
				return limited;
			});
			const retryFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
			const pending = yield* Effect.promise(() => retryFetchFn(url)).pipe(Effect.forkChild);
			yield* TestClock.adjust(999);
			expect(times).toEqual([
				0,
			]);
			yield* TestClock.adjust(1);
			expect(yield* Fiber.join(pending)).toBe(success);
			expect(times).toEqual([
				0,
				1_000,
			]);
		}
	}),
);

it.effect("honors delay-seconds and HTTP dates while keeping the exponential minimum", () =>
	Effect.gen(function* () {
		const clock = yield* Clock.Clock;
		yield* TestClock.setTime(Date.UTC(2026, 9, 16));
		for (const { delay, headerFn } of [
			{
				delay: 3_000,
				headerFn: (_now: number) => "3",
			},
			{
				delay: 60_000,
				headerFn: (_now: number) => "60",
			},
			{
				delay: 5_000,
				headerFn: (now: number) => new Date(now + 5_000).toUTCString(),
			},
			{
				delay: 1_000,
				headerFn: (_now: number) => "0",
			},
		]) {
			const startedAt = clock.currentTimeMillisUnsafe();
			const fetchFn = vi.fn<typeof fetch>(
				async (): Promise<Response> =>
					fetchFn.mock.calls.length === 1
						? new Response(null, {
								status: 429,
								headers: {
									"Retry-After": headerFn(startedAt),
								},
							})
						: new Response("signed"),
			);
			const retryFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
			const pending = yield* Effect.promise(() => retryFetchFn(url)).pipe(Effect.forkChild);
			yield* TestClock.adjust(delay - 1);
			expect(fetchFn).toHaveBeenCalledTimes(1);
			yield* TestClock.adjust(1);
			expect((yield* Fiber.join(pending)).status).toBe(200);
			expect(fetchFn).toHaveBeenCalledTimes(2);
		}
	}),
);

it.effect("settles after three retries and preserves the final 429 response body", () =>
	Effect.gen(function* () {
		const clock = yield* Clock.Clock;
		const times: number[] = [];
		const fetchFn = vi.fn<typeof fetch>(async () => {
			times.push(clock.currentTimeMillisUnsafe());
			return new Response("still limited", {
				status: 429,
			});
		});
		const retryFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
		const pending = yield* Effect.promise(() => retryFetchFn(url)).pipe(Effect.forkChild);
		yield* TestClock.adjust(7_000);
		const response = yield* Fiber.join(pending);
		expect(times).toEqual([
			0,
			1_000,
			3_000,
			7_000,
		]);
		expect(response.status).toBe(429);
		expect(yield* Effect.promise(() => response.text())).toBe("still limited");
		yield* TestClock.adjust(60_000);
		expect(fetchFn).toHaveBeenCalledTimes(4);
	}),
);

it.effect(
	"never shortens a provider cooldown or schedules a retry beyond the ninety-second budget",
	() =>
		Effect.gen(function* () {
			const longCooldown = new Response("wait", {
				status: 429,
				headers: {
					"Retry-After": "120",
				},
			});
			const longFetchFn = vi.fn<typeof fetch>(async () => longCooldown);
			const longRetryFetchFn = yield* createRateLimitRetryFetchFx(longFetchFn);
			expect(yield* Effect.promise(() => longRetryFetchFn(url))).toBe(longCooldown);
			yield* TestClock.adjust(120_000);
			expect(longFetchFn).toHaveBeenCalledTimes(1);

			const clock = yield* Clock.Clock;
			const startedAt = clock.currentTimeMillisUnsafe();
			const times: number[] = [];
			const fetchFn = vi.fn<typeof fetch>(async () => {
				times.push(clock.currentTimeMillisUnsafe() - startedAt);
				return new Response("wait", {
					status: 429,
					headers: {
						"Retry-After": "60",
					},
				});
			});
			const retryFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
			const pending = yield* Effect.promise(() => retryFetchFn(url)).pipe(Effect.forkChild);
			yield* TestClock.adjust(60_000);
			expect((yield* Fiber.join(pending)).status).toBe(429);
			expect(times).toEqual([
				0,
				60_000,
			]);
			yield* TestClock.adjust(60_000);
			expect(fetchFn).toHaveBeenCalledTimes(2);
		}),
);

it.effect("an aborted Request interrupts backoff without another transport attempt", () =>
	Effect.gen(function* () {
		const controller = new AbortController();
		const fetchFn = vi.fn<typeof fetch>(
			async () =>
				new Response(null, {
					status: 429,
				}),
		);
		const retryFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
		const request = new Request(url, {
			signal: controller.signal,
		});
		const pending = yield* Effect.tryPromise(() => retryFetchFn(request)).pipe(
			Effect.result,
			Effect.forkChild,
		);
		yield* TestClock.adjust(999);
		expect(fetchFn).toHaveBeenCalledTimes(1);
		controller.abort();
		expect(Result.isFailure(yield* Fiber.join(pending))).toBe(true);
		yield* TestClock.adjust(60_000);
		expect(fetchFn).toHaveBeenCalledTimes(1);
	}),
);

it.effect("returns other HTTP responses and propagates network failures without retrying", () =>
	Effect.gen(function* () {
		const unavailable = new Response("unavailable", {
			status: 503,
		});
		const httpFetchFn = vi.fn<typeof fetch>(async () => unavailable);
		const httpRetryFetchFn = yield* createRateLimitRetryFetchFx(httpFetchFn);
		expect(yield* Effect.promise(() => httpRetryFetchFn(url))).toBe(unavailable);
		const networkError = new TypeError("network unavailable");
		const networkFetchFn = vi.fn<typeof fetch>(async () => {
			throw networkError;
		});
		const networkRetryFetchFn = yield* createRateLimitRetryFetchFx(networkFetchFn);
		const result = yield* Effect.tryPromise({
			try: () => networkRetryFetchFn(url),
			catch: (cause) => cause,
		}).pipe(Effect.result);
		expect(Result.isFailure(result) && result.failure).toBe(networkError);
		yield* TestClock.adjust(60_000);
		expect(httpFetchFn).toHaveBeenCalledTimes(1);
		expect(networkFetchFn).toHaveBeenCalledTimes(1);
	}),
);

it.effect("fresh Request clones preserve a replayable signing POST body across attempts", () =>
	Effect.gen(function* () {
		const bodies: string[] = [];
		const requests: Request[] = [];
		const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
			const request = new Request(input, init);
			requests.push(request);
			bodies.push(await request.text());
			return new Response(null, {
				status: requests.length === 1 ? 429 : 200,
			});
		});
		const retryFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
		const request = new Request(url, {
			method: "POST",
			body: JSON.stringify({
				path: "game/saves/current.serasave",
				method: "PUT",
			}),
			headers: {
				"Content-Type": "application/json",
			},
		});
		const pending = yield* Effect.promise(() => retryFetchFn(request)).pipe(Effect.forkChild);
		yield* TestClock.adjust(1_000);
		expect((yield* Fiber.join(pending)).status).toBe(200);
		expect(bodies).toEqual([
			JSON.stringify({
				path: "game/saves/current.serasave",
				method: "PUT",
			}),
			JSON.stringify({
				path: "game/saves/current.serasave",
				method: "PUT",
			}),
		]);
		expect(requests[0]).not.toBe(requests[1]);
		expect(request.bodyUsed).toBe(false);
	}),
);
