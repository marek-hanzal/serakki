import { Effect } from "effect";
import { z } from "zod";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import { PurchasedProductSchema } from "../schema/PurchasedProductSchema";
import { PurchaseContractOrderSchema } from "~/purchase-contract/schema/PurchaseContractOrderSchema";
import type { StripeEntitlementSource } from "../service/StripeEntitlementSource";

// Stripe owns additional native fields; these schemas admit only the fields used here.
const pageSchema = z.looseObject({
	object: z.literal("list"),
	data: z.array(z.unknown()).max(100),
	has_more: z.boolean(),
});
const identitySchema = z.looseObject({
	id: IdSchema,
});
const ownershipSchema = z.looseObject({
	metadata: z.record(z.string(), z.string()).default({}),
});
const recordedProductSchema = ownershipSchema.extend({
	id: IdSchema,
	object: z.literal("product"),
});
const productFeatureSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("product_feature"),
	entitlement_feature: z.looseObject({
		id: IdSchema,
		object: z.literal("entitlements.feature"),
		lookup_key: IdSchema.refine((value) => value.trim().length > 0),
		active: z.boolean(),
	}),
});
const referenceSchema = z.union([
	IdSchema,
	identitySchema,
]);
const sessionSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("checkout.session"),
	customer: referenceSchema.nullable(),
	mode: z.enum([
		"payment",
		"setup",
		"subscription",
	]),
	status: z
		.enum([
			"open",
			"complete",
			"expired",
		])
		.nullable(),
	payment_status: z.enum([
		"paid",
		"unpaid",
		"no_payment_required",
	]),
	amount_total: z.number().int().nonnegative().nullable(),
	payment_intent: referenceSchema.nullable(),
	line_items: pageSchema,
	metadata: z.record(z.string(), z.string()).default({}),
});
const contractSessionSchema = z.looseObject({
	created: z.number().int().nonnegative(),
	currency: z.string(),
	amount_subtotal: z.number().int().nonnegative(),
	amount_total: z.number().int().nonnegative(),
	total_details: z.looseObject({
		amount_discount: z.number().int().nonnegative(),
		amount_tax: z.number().int().nonnegative(),
	}),
	customer_details: z.looseObject({
		email: z.email(),
	}),
});
const itemSchema = z.looseObject({
	id: IdSchema,
	quantity: z.number().int().positive(),
	price: z.looseObject({
		product: referenceSchema,
	}),
});
const paymentSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("payment_intent"),
	customer: referenceSchema.nullable(),
	status: z.enum([
		"requires_payment_method",
		"requires_confirmation",
		"requires_action",
		"processing",
		"requires_capture",
		"canceled",
		"succeeded",
	]),
	latest_charge: referenceSchema.nullable(),
});
const chargeSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("charge"),
	customer: referenceSchema.nullable(),
	paid: z.boolean(),
	captured: z.boolean(),
	amount: z.number().int().positive(),
	currency: IdSchema,
	amount_refunded: z.number().int().nonnegative(),
	status: z.enum([
		"succeeded",
		"pending",
		"failed",
	]),
});
const refundSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("refund"),
	charge: referenceSchema.nullable(),
	amount: z.number().int().positive(),
	currency: IdSchema,
	status: z
		.enum([
			"pending",
			"requires_action",
			"succeeded",
			"failed",
			"canceled",
		])
		.nullable(),
});
const readReferenceFn = (value: z.infer<typeof referenceSchema> | null): string | null =>
	typeof value === "string" || value === null ? value : value.id;

type StripeReadRoute =
	| "/v1/products"
	| "/v1/products/*/features"
	| "/v1/checkout/sessions"
	| "/v1/checkout/sessions/*/line_items"
	| "/v1/payment_intents/*"
	| "/v1/charges/*"
	| "/v1/refunds";

/** Captures server configuration; missing credentials fail reads rather than account startup. */
export const createStripeEntitlementSourceFx = Effect.fn("createStripeEntitlementSourceFx")(
	function* (props: {
		readonly key?: string;
		readonly environment: string;
		readonly fetchFn?: typeof fetch;
	}) {
		const fetchFn = props.fetchFn ?? fetch;
		const source = new StripeError({
			reason: "source",
		});
		const unavailable = new StripeError({
			reason: "unavailable",
		});
		const readJsonFx = (
			path: string,
			parameters: Readonly<Record<string, string>>,
			route: StripeReadRoute,
		) =>
			Effect.gen(function* () {
				if (!props.key || !props.environment)
					return yield* Effect.fail(
						new StripeError({
							reason: "configuration",
						}),
					);
				return yield* Effect.tryPromise({
					try: async (signal): Promise<unknown> => {
						const url = new URL(`https://api.stripe.com/v1/${path}`);
						url.search = new URLSearchParams(parameters).toString();
						const response = await fetchFn(url, {
							method: "GET",
							headers: {
								Authorization: `Bearer ${props.key}`,
								"Stripe-Version": "2026-09-30.endive",
							},
							redirect: "error",
							signal,
						});
						if (!response.ok) {
							await response.body?.cancel();
							throw unavailable;
						}
						return await response.json();
					},
					catch: () => unavailable,
				}).pipe((operation) =>
					measureCloudOperationFx("stripe.http", operation, {
						method: "GET",
						route,
						environment: props.environment,
					}),
				);
			});
		const readPagesFx = (
			route: StripeReadRoute,
			path: string,
			parameters: Readonly<Record<string, string>> = {},
		) =>
			Effect.gen(function* () {
				const values: unknown[] = [];
				let cursor = parameters.starting_after;
				const cursors = new Set<string>(
					cursor === undefined
						? []
						: [
								cursor,
							],
				);
				while (true) {
					const value = yield* readJsonFx(
						path,
						{
							...parameters,
							limit: "100",
							...(cursor === undefined
								? {}
								: {
										starting_after: cursor,
									}),
						},
						route,
					);
					const page = yield* Effect.try({
						try: () => pageSchema.parse(value),
						catch: () => source,
					});
					values.push(...page.data);
					if (!page.has_more) return values;
					const last = yield* Effect.try({
						try: () => identitySchema.parse(page.data.at(-1)),
						catch: () => source,
					});
					if (cursors.has(last.id)) return yield* Effect.fail(source);
					cursors.add(last.id);
					cursor = last.id;
				}
			});
		const readRefundsFx = (charge: z.infer<typeof chargeSchema>) =>
			Effect.gen(function* () {
				// Partial refunds retain the purchase; a full requested amount still needs settlement evidence.
				if (charge.amount_refunded < charge.amount) return true;
				if (charge.amount_refunded > charge.amount) return yield* Effect.fail(source);
				const values = yield* readPagesFx("/v1/refunds", "refunds", {
					charge: charge.id,
				});
				if (values.length === 0) return yield* Effect.fail(source);
				const ids = new Set<string>();
				let refunded = 0;
				for (const value of values) {
					const refund = yield* Effect.try({
						try: () => refundSchema.parse(value),
						catch: () => source,
					});
					if (
						readReferenceFn(refund.charge) !== charge.id ||
						refund.currency !== charge.currency ||
						ids.has(refund.id)
					)
						return yield* Effect.fail(source);
					ids.add(refund.id);
					if (refund.status === "succeeded") refunded += refund.amount;
					if (refunded > charge.amount) return yield* Effect.fail(source);
				}
				return refunded < charge.amount;
			});
		const readPaymentFx = (
			session: z.infer<typeof sessionSchema>,
			customer: string,
		): Effect.Effect<
			{
				readonly granted: boolean;
				readonly fulfilled: boolean;
			},
			StripeError
		> =>
			Effect.gen(function* () {
				if (session.payment_status === "unpaid")
					return {
						granted: false,
						fulfilled: false,
					};
				// Zero-cost orders have no PaymentIntent; positive orders must retain their payment evidence.
				if (session.payment_intent === null) {
					if (session.amount_total === 0)
						return {
							granted: true,
							fulfilled: true,
						};
					return yield* Effect.fail(source);
				}
				const value =
					typeof session.payment_intent === "string"
						? yield* readJsonFx(
								`payment_intents/${encodeURIComponent(session.payment_intent)}`,
								{
									"expand[]": "latest_charge",
								},
								"/v1/payment_intents/*",
							)
						: session.payment_intent;
				const payment = yield* Effect.try({
					try: () => paymentSchema.parse(value),
					catch: () => source,
				});
				if (
					payment.id !== readReferenceFn(session.payment_intent) ||
					readReferenceFn(payment.customer) !== customer
				)
					return yield* Effect.fail(source);
				if (payment.status !== "succeeded")
					return {
						granted: false,
						fulfilled: false,
					};
				if (payment.latest_charge === null) return yield* Effect.fail(source);
				const chargeValue =
					typeof payment.latest_charge === "string"
						? yield* readJsonFx(
								`charges/${encodeURIComponent(payment.latest_charge)}`,
								{},
								"/v1/charges/*",
							)
						: payment.latest_charge;
				const charge = yield* Effect.try({
					try: () => chargeSchema.parse(chargeValue),
					catch: () => source,
				});
				// biome-ignore lint/plugin/review-if-heavy-block: Payment and charge checks establish separate provider identities before paid or captured status can affect entitlement.
				if (
					charge.id !== readReferenceFn(payment.latest_charge) ||
					readReferenceFn(charge.customer) !== customer
				)
					return yield* Effect.fail(source);
				if (!charge.paid || !charge.captured || charge.status !== "succeeded")
					return {
						granted: false,
						fulfilled: false,
					};
				// A chargeback outcome is not authority to terminate the software licence.
				return {
					granted: yield* readRefundsFx(charge),
					fulfilled: true,
				};
			});
		const readItemsFx = (session: z.infer<typeof sessionSchema>) =>
			Effect.gen(function* () {
				if (!session.line_items.has_more) return session.line_items.data;
				const last = yield* Effect.try({
					try: () => identitySchema.parse(session.line_items.data.at(-1)),
					catch: () => source,
				});
				const remaining = yield* readPagesFx(
					"/v1/checkout/sessions/*/line_items",
					`checkout/sessions/${encodeURIComponent(session.id)}/line_items`,
					{
						starting_after: last.id,
					},
				);
				return [
					...session.line_items.data,
					...remaining,
				];
			});
		const readProductsFx = (ids: readonly string[]) =>
			Effect.gen(function* () {
				const products = new Map<string, unknown>();
				for (let index = 0; index < ids.length; index += 100) {
					const batch = ids.slice(index, index + 100);
					const value = yield* readJsonFx(
						"products",
						{
							limit: "100",
							...Object.fromEntries(
								batch.map((id, offset) => [
									`ids[${offset}]`,
									id,
								]),
							),
						},
						"/v1/products",
					);
					const page = yield* Effect.try({
						try: () => pageSchema.parse(value),
						catch: () => source,
					});
					// Stripe's ids filter cannot use cursors; each bounded batch must resolve exactly once.
					if (page.has_more) return yield* Effect.fail(source);
					const remaining = new Set(batch);
					for (const value of page.data) {
						const { id } = yield* Effect.try({
							try: () => identitySchema.parse(value),
							catch: () => source,
						});
						if (!remaining.delete(id)) return yield* Effect.fail(source);
						products.set(id, value);
					}
					if (remaining.size > 0) return yield* Effect.fail(source);
				}
				return products;
			});
		const readSessionsFx = (customer: string) =>
			Effect.gen(function* () {
				const admittedCustomer = yield* Effect.try({
					try: () => IdSchema.parse(customer),
					catch: () => source,
				});
				const values = yield* readPagesFx("/v1/checkout/sessions", "checkout/sessions", {
					customer: admittedCustomer,
					status: "complete",
					"expand[0]": "data.payment_intent.latest_charge",
					"expand[1]": "data.line_items",
				});
				const sessions: z.infer<typeof sessionSchema>[] = [];
				for (const value of values) {
					const session = yield* Effect.try({
						try: () => sessionSchema.parse(value),
						catch: () => source,
					});
					if (readReferenceFn(session.customer) !== admittedCustomer)
						return yield* Effect.fail(source);
					if (session.status === "complete" && session.mode === "payment")
						sessions.push(session);
				}
				return sessions;
			});
		const readItemProductsFx = (session: z.infer<typeof sessionSchema>) =>
			Effect.gen(function* () {
				const items = yield* readItemsFx(session);
				const products = new Set<string>();
				for (const value of items) {
					const item = yield* Effect.try({
						try: () => itemSchema.parse(value),
						catch: () => source,
					});
					products.add(
						typeof item.price.product === "string"
							? item.price.product
							: item.price.product.id,
					);
				}
				return [
					...products,
				];
			});
		const readProductFeaturesFx = (id: string) =>
			Effect.gen(function* () {
				const assignments = yield* readPagesFx(
					"/v1/products/*/features",
					`products/${encodeURIComponent(id)}/features`,
				);
				const features: {
					key: string;
					active: boolean;
				}[] = [];
				const ids = new Set<string>();
				const keys = new Set<string>();
				for (const assignment of assignments) {
					const attached = yield* Effect.try({
						try: () => productFeatureSchema.parse(assignment),
						catch: () => source,
					});
					const feature = attached.entitlement_feature;
					if (ids.has(attached.id) || keys.has(feature.lookup_key))
						return yield* Effect.fail(source);
					ids.add(attached.id);
					keys.add(feature.lookup_key);
					features.push({
						key: feature.lookup_key,
						active: feature.active,
					});
				}
				return features;
			});
		const service: StripeEntitlementSource = {
			readFx: Effect.fn("readStripeEntitlementsFx")(
				function* (customer, confirmPurchaseFx) {
					const sessions = yield* readSessionsFx(customer);
					const productIds = new Set<string>();
					const grantedProducts = new Set<string>();
					for (const session of sessions) {
						const payment = yield* readPaymentFx(session, customer);
						const ids = yield* readItemProductsFx(session);
						// Only our prepared Sessions have a purchase-time legal copy. Historical/unrelated native orders stay observable without inventing acceptance.
						if (payment.fulfilled && session.metadata.serakki_contract === "prepared") {
							const order = yield* Effect.try({
								try: () => {
									const native = contractSessionSchema.parse(session);
									return PurchaseContractOrderSchema.parse({
										id: session.id,
										customer,
										at: native.created,
										email: native.customer_details.email,
										currency: native.currency,
										subtotal: native.amount_subtotal,
										discount: native.total_details.amount_discount,
										tax: native.total_details.amount_tax,
										total: native.amount_total,
										consent: session.metadata.serakki_consent ?? null,
										consentHash: session.metadata.serakki_consent_hash ?? null,
										documents: session.metadata.serakki_contract_documents,
									});
								},
								catch: () => source,
							});
							yield* confirmPurchaseFx(order);
						}
						for (const id of ids) {
							productIds.add(id);
							// A valid second purchase preserves the right even if another purchase was fully refunded.
							if (payment.granted) grantedProducts.add(id);
						}
					}
					const values = yield* readProductsFx([
						...productIds,
					]);
					const products: PurchasedProductSchema.Type[] = [];
					for (const id of productIds) {
						const value = values.get(id);
						const product = yield* Effect.try({
							try: () => recordedProductSchema.parse(value),
							catch: () => source,
						});
						const code = product.metadata.license;
						const features = yield* readProductFeaturesFx(id);
						const observed = yield* Effect.try({
							try: () =>
								PurchasedProductSchema.parse({
									id,
									code:
										code === undefined || code.trim().length === 0
											? "unknown"
											: code,
									features: grantedProducts.has(id)
										? features
												.filter((feature) => feature.active)
												.map((feature) => feature.key)
										: [],
								}),
							catch: () => source,
						});
						products.push(observed);
					}
					return products;
				},
				Effect.timeoutOrElse({
					duration: 15_000,
					orElse: () => Effect.fail(unavailable),
				}),
			),
			readPaymentCustomerFx: Effect.fn("readStripePaymentCustomerFx")(
				function* (reference) {
					const value = yield* readJsonFx(
						`${reference.object === "charge" ? "charges" : "payment_intents"}/${encodeURIComponent(reference.id)}`,
						{},
						reference.object === "charge" ? "/v1/charges/*" : "/v1/payment_intents/*",
					);
					return yield* Effect.try({
						try: () => {
							const resolved = z
								.looseObject({
									id: z.literal(reference.id),
									object: z.literal(reference.object),
									customer: referenceSchema.nullable(),
								})
								.parse(value);
							return readReferenceFn(resolved.customer);
						},
						catch: () => source,
					});
				},
				Effect.timeoutOrElse({
					duration: 15_000,
					orElse: () => Effect.fail(unavailable),
				}),
			),
		};
		return service;
	},
);
