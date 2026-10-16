import { Effect, Exit } from "effect";
import { z } from "zod";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import { ProductSchema } from "../schema/ProductSchema";
import { LicenseSchema } from "../schema/LicenseSchema";
import type { StripeCatalog } from "../service/StripeCatalog";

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
const productSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("product"),
	active: z.boolean(),
	name: z.string().min(1),
	description: z.string().nullable(),
	metadata: z.record(z.string(), z.string()),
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
	amount_refunded: z.number().int().nonnegative(),
	disputed: z.boolean(),
	status: z.enum([
		"succeeded",
		"pending",
		"failed",
	]),
});
const disputeSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("dispute"),
	charge: referenceSchema,
	status: z.enum([
		"warning_needs_response",
		"warning_under_review",
		"warning_closed",
		"needs_response",
		"under_review",
		"won",
		"lost",
		"prevented",
	]),
});

const readReferenceFn = (value: z.infer<typeof referenceSchema> | null): string | null =>
	typeof value === "string" || value === null ? value : value.id;

type StripeReadRoute =
	| "/v1/products"
	| "/v1/products/*"
	| "/v1/checkout/sessions"
	| "/v1/checkout/sessions/*/line_items"
	| "/v1/payment_intents/*"
	| "/v1/charges/*"
	| "/v1/disputes";

/** Captures server configuration; missing credentials fail reads rather than account startup. */
export const createStripeCatalogFx = Effect.fn("createStripeCatalogFx")(function* (props: {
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
			const cursors = new Set<string>();
			let cursor: string | undefined;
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
	const readProductFx = (value: unknown) =>
		Effect.gen(function* () {
			const ownership = yield* Effect.try({
				try: () => ownershipSchema.parse(value),
				catch: () => source,
			});
			if (
				ownership.metadata.environment !== props.environment ||
				!Object.hasOwn(ownership.metadata, "license")
			)
				return undefined;
			return yield* Effect.try({
				try: () => {
					const product = productSchema.parse(value);
					return {
						active: product.active,
						product: ProductSchema.parse({
							id: product.id,
							license: product.metadata.license,
							name: product.name,
							...(product.description === null
								? {}
								: {
										description: product.description,
									}),
							type: product.metadata.type,
							kind: product.metadata.kind,
							...(Object.hasOwn(product.metadata, "pack")
								? {
										pack: product.metadata.pack,
									}
								: {}),
						}),
					};
				},
				catch: () => source,
			});
		});
	const readDisputesFx = (charge: z.infer<typeof chargeSchema>) =>
		Effect.gen(function* () {
			if (!charge.disputed) return true;
			const disputes = yield* readPagesFx("/v1/disputes", "disputes", {
				charge: charge.id,
			});
			for (const value of disputes) {
				const dispute = yield* Effect.try({
					try: () => disputeSchema.parse(value),
					catch: () => source,
				});
				if (readReferenceFn(dispute.charge) !== charge.id)
					return yield* Effect.fail(source);
				// Pending disputes retain access; only a dispute lost by us revokes this purchase.
				if (dispute.status === "lost") return false;
			}
			return true;
		});
	const readPaymentFx = (session: z.infer<typeof sessionSchema>, customer: string) =>
		Effect.gen(function* () {
			// Zero-cost orders have no PaymentIntent; positive orders must retain their payment evidence.
			if (session.payment_intent === null) {
				if (session.amount_total === 0) return true;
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
			if (payment.status !== "succeeded") return false;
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
			if (
				charge.id !== readReferenceFn(payment.latest_charge) ||
				readReferenceFn(charge.customer) !== customer
			)
				return yield* Effect.fail(source);
			if (
				!charge.paid ||
				!charge.captured ||
				charge.status !== "succeeded" ||
				charge.amount_refunded > 0
			)
				return false;
			return yield* readDisputesFx(charge);
		});
	const readCatalogFx = yield* Effect.gen(function* () {
		const values = yield* readPagesFx("/v1/products", "products", {
			active: "true",
		});
		const licenses = new Set<string>();
		const products: ProductSchema.Type[] = [];
		for (const value of values) {
			const admitted = yield* readProductFx(value);
			if (admitted === undefined || !admitted.active) continue;
			if (licenses.has(admitted.product.license)) return yield* Effect.fail(source);
			licenses.add(admitted.product.license);
			products.push(admitted.product);
		}
		return products;
	}).pipe(
		Effect.withSpan("readStripeCatalogFx"),
		Effect.timeoutOrElse({
			duration: 15_000,
			orElse: () => Effect.fail(unavailable),
		}),
		Effect.cachedWithTTL((exit) => (Exit.isSuccess(exit) ? "15 minutes" : 0)),
	);
	const service: StripeCatalog = {
		readCatalogFx: () => readCatalogFx,
		readLicensesFx: Effect.fn("readStripeLicensesFx")(
			function* (customer) {
				const admittedCustomer = yield* Effect.try({
					try: () => IdSchema.parse(customer),
					catch: () => source,
				});
				const values = yield* readPagesFx("/v1/checkout/sessions", "checkout/sessions", {
					customer: admittedCustomer,
					status: "complete",
					"expand[]": "data.payment_intent.latest_charge",
				});
				const products = new Map<
					string,
					| {
							readonly active: boolean;
							readonly product: ProductSchema.Type;
					  }
					| undefined
				>();
				const licenses = new Map<string, LicenseSchema.Type>();
				for (const value of values) {
					const session = yield* Effect.try({
						try: () => sessionSchema.parse(value),
						catch: () => source,
					});
					if (readReferenceFn(session.customer) !== admittedCustomer)
						return yield* Effect.fail(source);
					if (
						session.status !== "complete" ||
						session.mode !== "payment" ||
						session.payment_status === "unpaid"
					)
						continue;
					if (!(yield* readPaymentFx(session, admittedCustomer))) continue;
					const items = yield* readPagesFx(
						"/v1/checkout/sessions/*/line_items",
						`checkout/sessions/${encodeURIComponent(session.id)}/line_items`,
						{
							"expand[]": "data.price.product",
						},
					);
					for (const value of items) {
						const item = yield* Effect.try({
							try: () => itemSchema.parse(value),
							catch: () => source,
						});
						const productId = readReferenceFn(item.price.product);
						if (productId === null) return yield* Effect.fail(source);
						if (!products.has(productId)) {
							const productValue =
								typeof item.price.product === "string"
									? yield* readJsonFx(
											`products/${encodeURIComponent(productId)}`,
											{},
											"/v1/products/*",
										)
									: item.price.product;
							const product = yield* readProductFx(productValue);
							if (product !== undefined && product.product.id !== productId)
								return yield* Effect.fail(source);
							products.set(productId, product);
						}
						const admitted = products.get(productId);
						// Services need explicit offer terms; they cannot become permanent through an absent expiry.
						if (admitted === undefined || admitted.product.kind !== "serapack")
							continue;
						const product = admitted.product;
						const license = yield* Effect.try({
							try: () =>
								LicenseSchema.parse({
									license: product.license,
									product: product.id,
									purchase: session.id,
									pack: product.pack,
								}),
							catch: () => source,
						});
						licenses.set(
							JSON.stringify([
								session.id,
								license.product,
							]),
							license,
						);
					}
				}
				return [
					...licenses.values(),
				];
			},
			Effect.timeoutOrElse({
				duration: 15_000,
				orElse: () => Effect.fail(unavailable),
			}),
		),
	};
	return service;
});
