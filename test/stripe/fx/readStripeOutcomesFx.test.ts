import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vitest";
import { createStripeCatalogFx } from "~/stripe/fx/createStripeCatalogFx";
import { paymentFn, sessionFn } from "./createStripeCatalogFx.test/fixture";
import { createFixtureFn } from "./readStripeLicensesFx.batch.test/fixture";
import { createDisputeFixtureFn } from "./readStripeLicensesFx.disputes.test/fixture";

it.effect(
	"records zero-cost Mini and unknown Product metadata without catalogue or environment filtering",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn({
				purchases: 1,
				products: 4,
				items: 4,
			});
			fixture.sessions[0] = sessionFn("cs_0");
			fixture.products[0] = {
				id: "prod_0",
				object: "product",
				metadata: {
					license: "serakki-mini",
				},
			};
			fixture.products[1] = {
				id: "prod_1",
				object: "product",
				active: false,
				metadata: {
					license: "wrong code",
					environment: "other",
					kind: "broken",
				},
			};
			fixture.products[2] = {
				id: "prod_2",
				object: "product",
				metadata: {},
			};
			fixture.products[3] = {
				id: "prod_3",
				object: "product",
				metadata: {
					license: "  ",
				},
			};
			const source = yield* createStripeCatalogFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* source.readOutcomesFx("cus_owner")).toEqual([
				{
					product: "prod_0",
					license: "serakki-mini",
					state: "active",
				},
				{
					product: "prod_1",
					license: "wrong code",
					state: "active",
				},
				{
					product: "prod_2",
					license: "unknown",
					state: "active",
				},
				{
					product: "prod_3",
					license: "unknown",
					state: "active",
				},
			]);
			expect(fixture.requests).toHaveLength(2);
		}),
);

it.effect(
	"retains refunded and lost Products, distinguishes holds and lets a clean second purchase win",
	() =>
		Effect.gen(function* () {
			const fixture = createDisputeFixtureFn(
				[
					"under_review",
					"won",
					"lost",
				],
				5,
			);
			for (const index of [
				3,
				4,
			])
				fixture.sessions[index] = sessionFn(`cs_${index}`, {
					payment_status: "paid",
					amount_total: 2000,
					payment_intent: paymentFn(`pi_${index}`, {
						amount_refunded: index === 3 ? 1 : 2000,
					}),
				});
			const source = yield* createStripeCatalogFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(
				(yield* source.readOutcomesFx("cus_owner")).map((outcome) => outcome.state),
			).toEqual([
				"hold",
				"active",
				"inactive",
				"inactive",
				"inactive",
			]);
			expect(fixture.requests).toHaveLength(5);
			for (let index = 0; index < 5; index++)
				fixture.items.set(`cs_${index}`, [
					{
						id: `li_${index}`,
						quantity: 1,
						price: {
							product: "prod_0",
						},
					},
				]);
			expect(yield* source.readOutcomesFx("cus_owner")).toEqual([
				{
					product: "prod_0",
					license: "prod_0",
					state: "active",
				},
			]);
			fixture.sessions[1] = sessionFn("cs_1", {
				payment_status: "unpaid",
			});
			expect((yield* source.readOutcomesFx("cus_owner"))[0]?.state).toBe("hold");
			fixture.disputes.set("ch_pi_0", [
				{
					id: "du_0",
					object: "dispute",
					charge: "ch_pi_0",
					status: "lost",
				},
			]);
			expect((yield* source.readOutcomesFx("cus_owner"))[0]?.state).toBe("inactive");
		}),
);

it.effect("completes paginated purchase, item and Product batches before returning outcomes", () =>
	Effect.gen(function* () {
		for (const props of [
			{
				purchases: 101,
				products: 101,
				calls: 4,
				outcomes: 101,
			},
			{
				purchases: 1,
				products: 12,
				items: 12,
				inline: 2,
				calls: 3,
				outcomes: 12,
			},
		]) {
			const fixture = createFixtureFn(props);
			const source = yield* createStripeCatalogFx({
				key: "fixture",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* source.readOutcomesFx("cus_owner")).toHaveLength(props.outcomes);
			expect(fixture.requests).toHaveLength(props.calls);
		}
	}),
);

it.effect(
	"rejects foreign Customer and missing Product evidence rather than returning a partial observation",
	() =>
		Effect.gen(function* () {
			for (const failure of [
				"customer",
				"product",
			]) {
				const fixture = createFixtureFn({
					purchases: 1,
				});
				if (failure === "customer")
					fixture.sessions[0] = sessionFn("cs_0", {
						customer: "cus_foreign",
					});
				else fixture.products.length = 0;
				const source = yield* createStripeCatalogFx({
					key: "fixture",
					environment: "dev",
					fetchFn: fixture.fetchFn,
				});
				const result = yield* source.readOutcomesFx("cus_owner").pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe("source");
			}
		}),
);

it.effect(
	"bounds a fresh observation and aborts its HTTP read before a future Customer lock can remain stuck",
	() =>
		Effect.gen(function* () {
			let signal: AbortSignal | undefined;
			const fetchFn: typeof fetch = (_input, init) => {
				signal = init?.signal ?? undefined;
				return new Promise((_resolveFn, rejectFn) =>
					signal?.addEventListener("abort", () => rejectFn(new Error("aborted")), {
						once: true,
					}),
				);
			};
			const source = yield* createStripeCatalogFx({
				key: "fixture",
				environment: "dev",
				fetchFn,
			});
			const pending = yield* source
				.readOutcomesFx("cus_owner")
				.pipe(Effect.result, Effect.forkChild);
			yield* TestClock.adjust(15_000);
			const result = yield* Fiber.join(pending);
			expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
			expect(signal?.aborted).toBe(true);
		}),
);
