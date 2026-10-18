import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { createFixtureFn, sessionFn } from "./createStripeEntitlementSourceFx.test/fixture";

it.effect("missing configuration fails only reads and never contacts Stripe", () =>
	Effect.gen(function* () {
		for (const configuration of [
			{
				environment: "dev",
			},
			{
				key: "fixture-key",
				environment: "",
			},
		]) {
			const fixture = createFixtureFn();
			const catalog = yield* createStripeEntitlementSourceFx({
				...configuration,
				fetchFn: fixture.fetchFn,
			});
			const result = yield* catalog.readFx("cus_owner").pipe(Effect.result);
			expect(Result.isFailure(result) && result.failure.reason).toBe("configuration");
			expect(fixture.requests).toHaveLength(0);
		}
	}),
);

it.effect(
	"provider errors and broken pagination fail explicitly without serializing provider bodies or request secrets",
	() =>
		Effect.gen(function* () {
			for (const responseFn of [
				() =>
					Response.json(
						{
							secret: "fixture-secret",
						},
						{
							status: 403,
						},
					),
				() =>
					Response.json({
						object: "list",
						data: [],
						has_more: true,
					}),
				() =>
					Response.json({
						object: "list",
						data: [
							sessionFn("cs_loop"),
						],
						has_more: true,
					}),
			]) {
				const fetchFn: typeof fetch = async () => responseFn();
				const catalog = yield* createStripeEntitlementSourceFx({
					key: "fixture-secret",
					environment: "dev",
					fetchFn,
				});
				const result = yield* catalog.readFx("cus_owner").pipe(Effect.result);
				expect(Result.isFailure(result)).toBe(true);
				if (Result.isFailure(result))
					expect(JSON.stringify(result.failure)).not.toContain("fixture-secret");
			}
		}),
);

it.effect("interrupts a pending native fetch and bounds the complete read lifetime", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | undefined;
		const fetchFn: typeof fetch = (_input, init) => {
			signal = init?.signal ?? undefined;
			return new Promise((_resolve, reject) =>
				signal?.addEventListener("abort", () => reject(new Error("aborted")), {
					once: true,
				}),
			);
		};
		const catalog = yield* createStripeEntitlementSourceFx({
			key: "fixture-key",
			environment: "dev",
			fetchFn,
		});
		const interrupted = yield* catalog.readFx("cus_owner").pipe(Effect.forkChild);
		yield* Effect.yieldNow;
		yield* Fiber.interrupt(interrupted);
		expect(signal?.aborted).toBe(true);
		const timed = yield* catalog.readFx("cus_owner").pipe(Effect.result, Effect.forkChild);
		yield* TestClock.adjust(15_000);
		const result = yield* Fiber.join(timed);
		expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
		expect(signal?.aborted).toBe(true);
	}),
);
