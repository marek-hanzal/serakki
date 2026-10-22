import { createHash } from "node:crypto";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PurchaseContractDocuments } from "~/purchase-contract/constant/PurchaseContractDocuments";
import type { PurchaseContractDraftSchema } from "~/purchase-contract/schema/PurchaseContractDraftSchema";
import { StripeError } from "../error/StripeError";
import { postStripeFormFx } from "./postStripeFormFx";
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
	readonly policy?: string;
	readonly prepareContractFx?: (
		draft: PurchaseContractDraftSchema.Type,
	) => Effect.Effect<void, StripeError>;
	readonly fetchFn?: typeof fetch;
}) {
	const fetchFn = props.fetchFn ?? fetch;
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
			const { input, product } = yield* Effect.try({
				try: () => {
					IdSchema.parse(customer);
					const input = CheckoutRequestSchema.parse(request);
					const offers = z.array(ProductSchema).parse(JSON.parse(props.offers ?? ""));
					const matches = offers.filter((product) => product.license === input.license);
					const product = matches.length === 1 ? matches[0] : undefined;
					if (!product) throw configuration;
					return {
						input,
						product,
					};
				},
				catch: () => configuration,
			});
			if (product.price === null)
				return yield* Effect.fail(
					new StripeError({
						reason: "product-unavailable",
					}),
				);
			const { price, origin, amount, ui, publicKey, policy, consent, consentHash } =
				yield* Effect.try({
					try: () => {
						const price = product.price;
						if (price === null) throw configuration;
						if (product.license === "serakki-mini" && price.amount !== 0)
							throw configuration;
						const amount = readPriceAmountFn(price, product.discount);
						const publicKey = CheckoutSchema.shape.publicKey.parse(props.publicKey);
						const policy =
							props.policy === undefined && !props.prepareContractFx && amount === 0
								? null
								: z
										.strictObject({
											consent: z.string().min(1).max(1200),
											termsUrl: z
												.url()
												.refine(
													(url) => new URL(url).protocol === "https:",
												),
											licenseUrl: z
												.url()
												.refine(
													(url) => new URL(url).protocol === "https:",
												),
										})
										.parse(JSON.parse(props.policy ?? ""));
						if (amount > 0 && (!policy || input.consent !== policy.consent))
							throw configuration;
						const consent = amount > 0 && policy ? policy.consent : null;
						const consentHash =
							consent === null
								? null
								: createHash("sha256").update(consent).digest("hex");
						return {
							price,
							origin: new URL(z.url().parse(props.origin)).origin,
							amount,
							ui: amount === 0 ? "elements" : "embedded_page",
							publicKey,
							policy,
							consent,
							consentHash,
						};
					},
					catch: () => configuration,
				});
			const country = amount > 0 ? input.country : undefined;
			if (amount > 0 && (country === undefined || !product.countries?.includes(country)))
				return yield* Effect.fail(
					new StripeError({
						reason: "country-unavailable",
					}),
				);
			// The tag is random per attempt but stable across retries and repeated submission of that attempt.
			const integration = Array.from(
				createHash("sha256").update(input.attempt).digest().subarray(0, 8),
				(value) => String.fromCharCode(97 + (value % 26)),
			).join("");
			const fields = new URLSearchParams({
				mode: "payment",
				customer,
				currency: "eur",
				"line_items[0][price]": price.id,
				"line_items[0][quantity]": "1",
				ui_mode: ui,
				"managed_payments[enabled]": String(amount > 0),
				integration_identifier: `serakki_${integration}`,
				"metadata[serakki_contract]": "prepared",
				"metadata[serakki_contract_documents]": PurchaseContractDocuments.hash,
			});
			if (product.discount) fields.set("discounts[0][coupon]", product.discount.id);
			if (amount === 0) {
				const home = product.license === "serakki-mini" ? "mini" : "serakki";
				fields.set("return_url", `${origin}/my/${home}/home?checkout=complete`);
				fields.set("automatic_tax[enabled]", "false");
				fields.set("invoice_creation[enabled]", "false");
			} else {
				fields.set("redirect_on_completion", "never");
				fields.set("branding_settings[background_color]", "#151020");
				fields.set("branding_settings[button_color]", "#f05bb8");
				fields.set("branding_settings[font_family]", "inter");
				fields.set("branding_settings[border_style]", "rounded");
				if (!consentHash) return yield* Effect.fail(configuration);
				fields.set("metadata[serakki_consent]", "accepted");
				fields.set("metadata[serakki_consent_hash]", consentHash);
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
						country,
						policy,
						consentHash,
						PurchaseContractDocuments.hash,
						input.attempt,
					]),
				)
				.digest("hex");
			if (country !== undefined) {
				// Embedded Checkout takes its initial billing country from the mapped Customer.
				// This is a prefill only; Radar still checks the final address inside Stripe.
				const updated = yield* postStripeFormFx({
					key: props.key,
					path: `customers/${customer}`,
					body: new URLSearchParams({
						"address[country]": country,
					}).toString(),
					idempotencyKey: `country_${key}`,
					fetchFn,
				});
				yield* Effect.try({
					try: () =>
						z
							.object({
								id: z.literal(customer),
								address: z.object({
									country: z.literal(country),
								}),
							})
							.parse(updated),
					catch: () => source,
				});
			}
			const value = yield* postStripeFormFx({
				key: props.key,
				path: "checkout/sessions",
				body,
				idempotencyKey: key,
				fetchFn,
			});
			const nativeSession = yield* Effect.try({
				try: () => {
					const session = z
						.looseObject({
							id: IdSchema,
							object: z.literal("checkout.session"),
							customer: z.literal(customer),
							mode: z.literal("payment"),
							status: z.literal("open"),
							currency: z.literal("eur"),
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
					if (consentHash)
						z.looseObject({
							metadata: z.looseObject({
								serakki_consent: z.literal("accepted"),
								serakki_consent_hash: z.literal(consentHash),
							}),
						}).parse(value);
					return CheckoutSchema.parse({
						id: session.id,
						clientSecret: session.client_secret,
						publicKey,
						ui,
					});
				},
				catch: () => source,
			});
			if (props.prepareContractFx && policy)
				yield* props.prepareContractFx({
					customer,
					session: nativeSession.id,
					license: product.license,
					name: product.name,
					description: product.description ?? "",
					subtotal: price.amount,
					discount: price.amount - amount,
					promotion: product.discount?.name ?? null,
					consent,
					termsUrl: policy.termsUrl,
					licenseUrl: policy.licenseUrl,
				});
			return nativeSession;
		}),
	};
	return checkout;
});
