import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestConsole } from "effect/testing";
import { expect } from "vitest";
import { z } from "zod";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import {
	createFixtureFn,
	itemFn,
	paymentFn,
	productFn,
	sessionFn,
} from "./createStripeEntitlementSourceFx.test/fixture";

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
			fixture.pages.set("/v1/products", [
				productFn("prod_private_one"),
			]);
			const catalog = yield* createStripeEntitlementSourceFx({
				key: "private-api-key",
				environment: "dev",
				fetchFn: fixture.fetchFn,
			});
			expect(yield* TestConsole.logLines).toEqual([]);
			expect(yield* catalog.readFx("cus_owner")).toHaveLength(1);
			const lines = yield* TestConsole.logLines;
			const records = lines.map(
				(line) => recordSchema.parse(JSON.parse(String(line))).message,
			);
			expect(records).toHaveLength(fixture.requests.length);
			expect(records.map((record) => record.route)).toEqual([
				"/v1/checkout/sessions",
				"/v1/payment_intents/*",
				"/v1/charges/*",
				"/v1/disputes",
				"/v1/checkout/sessions/*/line_items",
				"/v1/products",
				"/v1/products/*/features",
			]);
			expect(records.every((record) => record.outcome === "success")).toBe(true);
			expect(JSON.stringify(lines)).not.toMatch(
				/private|cus_owner|starting_after|Authorization|expand/,
			);
		}),
);
