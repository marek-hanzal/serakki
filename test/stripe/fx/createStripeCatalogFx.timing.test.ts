import { it } from "@effect/vitest";
import { Effect, Fiber, Result } from "effect";
import { TestClock, TestConsole } from "effect/testing";
import { expect, vi } from "vitest";
import { z } from "zod";
import { createStripeCatalogFx } from "~/stripe/fx/createStripeCatalogFx";
import {
	createFixtureFn,
	itemFn,
	paymentFn,
	productFn,
	sessionFn,
} from "./createStripeCatalogFx.test/fixture";

const recordSchema = z.object({
	message: z.object({
		operation: z.literal("stripe.http"),
		method: z.literal("GET"),
		route: z.string(),
		elapsedMs: z.number(),
		outcome: z.enum([
			"success",
			"failure",
			"interrupted",
		]),
	}),
});

it.effect(
	"records every Stripe HTTP page and object using endpoint classes without private identifiers",
	() =>
		Effect.gen(function* () {
			const fixture = createFixtureFn();
			fixture.pages.set("/v1/products", [
				productFn("prod_private_one"),
				productFn("prod_private_two"),
			]);
			fixture.pages.set("/v1/checkout/sessions", [
				sessionFn("cs_private", {
					payment_status: "paid",
					amount_total: 2000,
					payment_intent: "pi_private",
				}),
			]);
			fixture.objects.set("/v1/payment_intents/pi_private", {
				...paymentFn("pi_private"),
				latest_charge: "ch_private",
			});
			fixture.objects.set("/v1/charges/ch_private", {
				id: "ch_private",
				object: "charge",
				customer: "cus_owner",
				paid: true,
				captured: true,
				status: "succeeded",
				amount_refunded: 0,
				disputed: true,
			});
			fixture.pages.set("/v1/disputes", [
				{
					id: "du_private",
					object: "dispute",
					charge: "ch_private",
					status: "won",
				},
			]);
			fixture.pages.set("/v1/checkout/sessions/cs_private/line_items", [
				itemFn("li_private_one", "prod_private_one"),
				itemFn("li_private_two", "prod_private_one"),
			]);
			fixture.objects.set("/v1/products/prod_private_one", productFn("prod_private_one"));
			const catalog = yield* createStripeCatalogFx({
				key: "private-api-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* TestConsole.logLines).toEqual([]);
			expect(yield* catalog.readCatalogFx()).toHaveLength(2);
			expect(yield* catalog.readLicensesFx("cus_owner")).toHaveLength(1);
			const lines = yield* TestConsole.logLines;
			const records = lines.map(
				(line) => recordSchema.parse(JSON.parse(String(line))).message,
			);
			expect(records).toHaveLength(fixture.requests.length);
			expect(records.map((record) => record.route)).toEqual([
				"/v1/products",
				"/v1/products",
				"/v1/checkout/sessions",
				"/v1/payment_intents/*",
				"/v1/charges/*",
				"/v1/disputes",
				"/v1/checkout/sessions/*/line_items",
				"/v1/checkout/sessions/*/line_items",
				"/v1/products/*",
			]);
			expect(records.every((record) => record.outcome === "success")).toBe(true);
			expect(JSON.stringify(lines)).not.toMatch(
				/private|cus_owner|starting_after|Authorization|expand/,
			);
		}),
);

it.effect(
	"HTTP timing includes JSON body settlement rather than stopping at response headers",
	() =>
		Effect.gen(function* () {
			const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
			const response = Response.json({
				object: "list",
				data: [],
				has_more: false,
			});
			const readBodyFn = response.json.bind(response);
			vi.spyOn(response, "json").mockImplementation(() =>
				runPromiseFn(Effect.sleep(37).pipe(Effect.andThen(Effect.promise(readBodyFn)))),
			);
			const catalog = yield* createStripeCatalogFx({
				key: "private-api-key",
				environment: "dev",
				fetchFn: () => runPromiseFn(Effect.sleep(11).pipe(Effect.as(response))),
			});
			const pending = yield* catalog.readCatalogFx().pipe(Effect.forkChild);
			yield* TestClock.adjust(11);
			expect(yield* TestConsole.logLines).toEqual([]);
			yield* TestClock.adjust(37);
			expect(yield* Fiber.join(pending)).toEqual([]);
			const lines = yield* TestConsole.logLines;
			expect(lines).toHaveLength(1);
			expect(recordSchema.parse(JSON.parse(String(lines[0]))).message).toEqual({
				operation: "stripe.http",
				method: "GET",
				route: "/v1/products",
				elapsedMs: 48,
				outcome: "success",
			});
		}),
);

it.effect(
	"provider HTTP and JSON failures keep their public Stripe error and log no private response body",
	() =>
		Effect.gen(function* () {
			for (const responseFn of [
				() =>
					new Response("private-provider-error", {
						status: 503,
					}),
				() => new Response("private-invalid-json"),
			]) {
				const catalog = yield* createStripeCatalogFx({
					key: "private-api-key",
					environment: "dev",
					fetchFn: async () => responseFn(),
				});
				const result = yield* catalog.readCatalogFx().pipe(Effect.result);
				expect(Result.isFailure(result) && result.failure.reason).toBe("unavailable");
			}
			const lines = yield* TestConsole.logLines;
			expect(lines).toHaveLength(2);
			for (const line of lines)
				expect(recordSchema.parse(JSON.parse(String(line))).message).toMatchObject({
					route: "/v1/products",
					outcome: "failure",
				});
			expect(JSON.stringify(lines)).not.toContain("private");
		}),
);
