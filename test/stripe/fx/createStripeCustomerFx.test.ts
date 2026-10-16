import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect, vi } from "vitest";
import { createStripeCustomerFx } from "~/stripe/fx/createStripeCustomerFx";

const user = {
	id: "account",
	email: "player@example.test",
};
const until = 24 * 60 * 60 * 1_000;
const createdFn = () =>
	Response.json({
		id: "cus_account",
		object: "customer",
	});

it.effect(
	"retries transport and rate limits with identical parameters and one opaque operation key",
	() =>
		Effect.gen(function* () {
			const requests: Request[] = [];
			const fetchFn: typeof fetch = async (input, init) => {
				requests.push(new Request(input, init));
				if (requests.length === 1)
					throw new TypeError("fixture-private-key network failure");
				if (requests.length === 2)
					return new Response(null, {
						status: 429,
					});
				return createdFn();
			};
			const customer = yield* createStripeCustomerFx({
				key: "fixture-private-key",
				environment: "dev",
				fetchFn,
			});
			expect(requests).toHaveLength(0);
			const pending = yield* customer.createFx(user, until).pipe(Effect.forkChild);
			yield* TestClock.adjust(2_000);
			expect(yield* Fiber.join(pending)).toBe("cus_account");
			expect(requests).toHaveLength(3);
			const key = requests[0]?.headers.get("Idempotency-Key");
			expect(key).toMatch(/^[a-f0-9]{64}$/);
			for (const request of requests) {
				expect(request.url).toBe("https://api.stripe.com/v1/customers");
				expect(request.method).toBe("POST");
				expect(request.redirect).toBe("error");
				expect(request.headers.get("Authorization")).toBe("Bearer fixture-private-key");
				expect(request.headers.get("Stripe-Version")).toBe("2026-09-30.endive");
				expect(request.headers.get("Idempotency-Key")).toBe(key);
				expect(yield* Effect.promise(() => request.text())).toBe(
					new URLSearchParams({
						email: user.email,
					}).toString(),
				);
			}
			yield* customer.createFx(user, until);
			expect(requests[3]?.headers.get("Idempotency-Key")).toBe(key);
			yield* customer.createFx(
				{
					...user,
					id: "other",
				},
				until,
			);
			expect(requests[4]?.headers.get("Idempotency-Key")).not.toBe(key);
		}),
);

it.effect(
	"stops permanent errors and malformed Customer responses without exposing provider details",
	() =>
		Effect.gen(function* () {
			for (const responseFn of [
				() =>
					Response.json(
						{
							error: "fixture-private-key",
						},
						{
							status: 401,
						},
					),
				() =>
					Response.json(
						{
							error: "fixture-private-key",
						},
						{
							status: 503,
							headers: {
								"Stripe-Should-Retry": "false",
							},
						},
					),
				() =>
					Response.json({
						id: "prod_other",
						object: "product",
					}),
			]) {
				const fetchFn = vi.fn<typeof fetch>(async () => responseFn());
				const customer = yield* createStripeCustomerFx({
					key: "fixture-private-key",
					environment: "dev",
					fetchFn,
				});
				const result = yield* customer.createFx(user, until).pipe(Effect.result);
				expect(Result.isFailure(result)).toBe(true);
				expect(fetchFn).toHaveBeenCalledOnce();
				if (Result.isFailure(result))
					expect(JSON.stringify(result.failure)).not.toContain("fixture-private");
			}
			const fetchFn = vi.fn<typeof fetch>();
			const missing = yield* createStripeCustomerFx({
				environment: "dev",
				fetchFn,
			});
			const result = yield* missing.createFx(user, until).pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("configuration");
			expect(fetchFn).not.toHaveBeenCalled();
		}),
);

it.effect("bounds concurrent-key and provider-directed retries to three attempts", () =>
	Effect.gen(function* () {
		for (const responseFn of [
			() =>
				new Response(null, {
					status: 409,
				}),
			() =>
				new Response(null, {
					status: 400,
					headers: {
						"Stripe-Should-Retry": "true",
					},
				}),
		]) {
			const fetchFn = vi.fn<typeof fetch>(async () => responseFn());
			const customer = yield* createStripeCustomerFx({
				key: "fixture-key",
				environment: "dev",
				fetchFn,
			});
			const pending = yield* customer
				.createFx(user, until)
				.pipe(Effect.result, Effect.forkChild);
			yield* TestClock.adjust(2_000);
			const result = yield* Fiber.join(pending);
			expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
			expect(fetchFn).toHaveBeenCalledTimes(3);
		}
	}),
);

it.effect("cancels pending attempts and bounds the complete retry lifetime", () =>
	Effect.gen(function* () {
		const signals: AbortSignal[] = [];
		const fetchFn: typeof fetch = (_input, init) => {
			const signal = init?.signal;
			if (!signal) throw new Error("Missing cancellation signal.");
			signals.push(signal);
			return new Promise((_resolve, reject) =>
				signal.addEventListener("abort", () => reject(new Error("aborted")), {
					once: true,
				}),
			);
		};
		const customer = yield* createStripeCustomerFx({
			key: "fixture-key",
			environment: "dev",
			fetchFn,
		});
		const interrupted = yield* customer.createFx(user, until).pipe(Effect.forkChild);
		yield* Effect.yieldNow;
		yield* Fiber.interrupt(interrupted);
		expect(signals[0]?.aborted).toBe(true);
		const pending = yield* customer.createFx(user, until).pipe(Effect.result, Effect.forkChild);
		yield* TestClock.adjust(15_000);
		const result = yield* Fiber.join(pending);
		expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
		expect(signals).toHaveLength(4);
		expect(signals.every((signal) => signal.aborted)).toBe(true);
	}),
);

it.effect("stops retries before the retained operation key can expire", () =>
	Effect.gen(function* () {
		const fetchFn = vi.fn<typeof fetch>(async () => {
			throw new TypeError("unknown outcome");
		});
		const customer = yield* createStripeCustomerFx({
			key: "fixture-key",
			environment: "dev",
			fetchFn,
		});
		const pending = yield* customer.createFx(user, 4_001).pipe(Effect.result, Effect.forkChild);
		yield* TestClock.adjust(2_000);
		const result = yield* Fiber.join(pending);
		expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
		expect(fetchFn).toHaveBeenCalledOnce();
	}),
);
