import { createHash } from "node:crypto";
import { Effect, Schedule } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import { CheckoutRequestSchema } from "../schema/CheckoutRequestSchema";
import { CheckoutSchema } from "../schema/CheckoutSchema";
import { ProductSchema } from "../schema/ProductSchema";
import type { StripeCheckout } from "../service/StripeCheckout";

/** Trusted deployment offers select Price and Coupon; the browser supplies neither IDs nor amounts. */
export const createStripeCheckoutFx = Effect.fn("createStripeCheckoutFx")(function* (props: {
	readonly key?: string;
	readonly environment: string;
	readonly origin: string;
	readonly offers: string | undefined;
	readonly fetchFn?: typeof fetch;
}) {
	const fetchFn = props.fetchFn ?? fetch;
	const unavailable = new StripeError({
		reason: "unavailable",
	});
	const transient = new StripeError({
		reason: "unavailable",
	});
	const configuration = new StripeError({
		reason: "configuration",
	});
	const source = new StripeError({
		reason: "source",
	});
	const checkout: StripeCheckout = {
		createFx: Effect.fn("createCheckoutFx")(function* (customer, request) {
			if (!props.key || !props.environment || !props.offers)
				return yield* Effect.fail(configuration);
			const { input, price, product, origin } = yield* Effect.try({
				try: () => {
					IdSchema.parse(customer);
					const input = CheckoutRequestSchema.parse(request);
					const offers = z.array(ProductSchema).parse(JSON.parse(props.offers ?? ""));
					const matches = offers.filter((product) => product.license === input.license);
					const product = matches.length === 1 ? matches[0] : undefined;
					const price = product?.prices.find(
						(price) => price.currency === input.currency,
					);
					// Mini stays a free application even if its deployment configuration is accidentally changed.
					if (
						product?.kind !== "application" ||
						price?.amount !== 0 ||
						product.discount !== null
					)
						throw configuration;
					return {
						input,
						product,
						price,
						origin: new URL(z.url().parse(props.origin)).origin,
					};
				},
				catch: () => configuration,
			});
			const body = new URLSearchParams({
				mode: "payment",
				customer,
				currency: input.currency,
				"line_items[0][price]": price.id,
				"line_items[0][quantity]": "1",
				success_url: `${origin}/my/dashboard/catalog?checkout=complete`,
				cancel_url: `${origin}/my/dashboard/catalog?checkout=cancelled`,
			}).toString();
			const key = createHash("sha256")
				.update(
					JSON.stringify([
						"checkout",
						props.environment,
						customer,
						product.id,
						input.currency,
						input.attempt,
					]),
				)
				.digest("hex");
			const value = yield* Effect.tryPromise({
				try: async (signal): Promise<unknown> => {
					const response = await fetchFn("https://api.stripe.com/v1/checkout/sessions", {
						method: "POST",
						headers: {
							Authorization: `Bearer ${props.key}`,
							"Stripe-Version": "2026-09-30.endive",
							"Content-Type": "application/x-www-form-urlencoded",
							"Idempotency-Key": key,
						},
						body,
						redirect: "error",
						signal,
					});
					if (!response.ok) {
						await response.body?.cancel().catch(() => undefined);
						const retry = response.headers.get("Stripe-Should-Retry");
						throw retry === "true" ||
							(retry !== "false" &&
								(response.status === 409 ||
									response.status === 429 ||
									response.status >= 500))
							? transient
							: unavailable;
					}
					return await response.json();
				},
				catch: (cause) => {
					if (cause instanceof StripeError) return cause;
					if (cause instanceof SyntaxError) return source;
					return transient;
				},
			}).pipe(
				Effect.timeoutOrElse({
					duration: 4_000,
					orElse: () => Effect.fail(transient),
				}),
				Effect.retry({
					times: 2,
					schedule: Schedule.exponential(500).pipe(Schedule.jittered),
					while: (error) => error === transient,
				}),
				Effect.timeoutOrElse({
					duration: 15_000,
					orElse: () => Effect.fail(unavailable),
				}),
			);
			return yield* Effect.try({
				try: () => {
					const session = z
						.looseObject({
							id: IdSchema,
							object: z.literal("checkout.session"),
							customer: z.literal(customer),
							mode: z.literal("payment"),
							status: z.literal("open"),
							currency: z.literal(input.currency),
							amount_total: z.literal(0),
							url: CheckoutSchema.shape.url,
						})
						.parse(value);
					return CheckoutSchema.parse({
						id: session.id,
						url: session.url,
					});
				},
				catch: () => source,
			});
		}),
	};
	return checkout;
});
