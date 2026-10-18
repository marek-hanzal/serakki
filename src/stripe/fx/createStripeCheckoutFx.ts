import { createHash } from "node:crypto";
import { Effect, Schedule } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import { CheckoutRequestSchema } from "../schema/CheckoutRequestSchema";
import { CheckoutSchema } from "../schema/CheckoutSchema";
import { ProductSchema } from "../schema/ProductSchema";
import type { StripeCheckout } from "../service/StripeCheckout";
import { readPriceAmountFn } from "../fn/readPriceAmountFn";

/** Trusted deployment offers select Price and Coupon; the browser supplies neither IDs nor amounts. */
export const createStripeCheckoutFx = Effect.fn("createStripeCheckoutFx")(function* (props: {
	readonly key?: string;
	readonly publicKey?: string;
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
			if (!props.key || !props.publicKey || !props.environment || !props.offers)
				return yield* Effect.fail(configuration);
			const { input, price, product, origin, amount, ui, publicKey } = yield* Effect.try({
				try: () => {
					IdSchema.parse(customer);
					const input = CheckoutRequestSchema.parse(request);
					const offers = z.array(ProductSchema).parse(JSON.parse(props.offers ?? ""));
					const matches = offers.filter((product) => product.license === input.license);
					const product = matches.length === 1 ? matches[0] : undefined;
					const price = product?.prices.find(
						(price) => price.currency === input.currency,
					);
					if (!product || !price) throw configuration;
					if (product.license === "serakki-mini" && price.amount !== 0)
						throw configuration;
					const amount = readPriceAmountFn(price, product.discount);
					const publicKey = CheckoutSchema.shape.publicKey.parse(props.publicKey);
					return {
						input,
						product,
						price,
						origin: new URL(z.url().parse(props.origin)).origin,
						amount,
						ui: amount === 0 ? "elements" : "embedded_page",
						publicKey,
					};
				},
				catch: () => configuration,
			});
			// The tag is random per attempt but stable across retries and repeated submission of that attempt.
			const integration = Array.from(
				createHash("sha256").update(input.attempt).digest().subarray(0, 8),
				(value) => String.fromCharCode(97 + (value % 26)),
			).join("");
			const fields = new URLSearchParams({
				mode: "payment",
				customer,
				currency: input.currency,
				"line_items[0][price]": price.id,
				"line_items[0][quantity]": "1",
				ui_mode: ui,
				"managed_payments[enabled]": String(amount > 0),
				integration_identifier: `serakki_${integration}`,
			});
			if (product.discount) fields.set("discounts[0][coupon]", product.discount.id);
			if (amount === 0) {
				fields.set("return_url", `${origin}/my/serapacks?checkout=complete`);
				fields.set("automatic_tax[enabled]", "false");
				fields.set("invoice_creation[enabled]", "false");
			} else {
				fields.set("redirect_on_completion", "never");
				fields.set("branding_settings[background_color]", "#151020");
				fields.set("branding_settings[button_color]", "#f05bb8");
				fields.set("branding_settings[font_family]", "inter");
				fields.set("branding_settings[border_style]", "rounded");
			}
			const body = fields.toString();
			const key = createHash("sha256")
				.update(
					JSON.stringify([
						"checkout",
						props.environment,
						customer,
						product.id,
						price.id,
						product.discount?.id ?? null,
						amount,
						ui,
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
							amount_subtotal: z.literal(price.amount),
							amount_total: amount === 0 ? z.literal(0) : z.number().int().positive(),
							total_details: z.looseObject({
								amount_discount: z.literal(price.amount - amount),
							}),
							ui_mode: z.literal(ui),
							managed_payments: z.looseObject({
								enabled: z.literal(amount > 0),
							}),
							client_secret: z.string().min(1),
						})
						.parse(value);
					return CheckoutSchema.parse({
						id: session.id,
						clientSecret: session.client_secret,
						publicKey,
						ui,
					});
				},
				catch: () => source,
			});
		}),
	};
	return checkout;
});
