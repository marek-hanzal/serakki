import { Effect } from "effect";
import { z } from "zod";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import { ProductSchema } from "../schema/ProductSchema";
import { LicenseSchema } from "../schema/LicenseSchema";
import type { LicenseStateSchema } from "../schema/LicenseStateSchema";
import { LicenseOutcomeSchema } from "../schema/LicenseOutcomeSchema";
import { resolveLicenseOutcomesFn } from "../fn/resolveLicenseOutcomesFn";
import type { StripeCatalog } from "../service/StripeCatalog";
import type { StripeLicenseSource } from "../service/StripeLicenseSource";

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
// Current offer prices never participate in historical ownership admission.
const ownedProductSchema = z.discriminatedUnion("kind", [
	ProductSchema.options[0].omit({
		prices: true,
	}),
	ProductSchema.options[1].omit({
		prices: true,
	}),
]);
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
	line_items: pageSchema,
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
						product: ownedProductSchema.parse({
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
	const readDisputesFx = (
		charge: z.infer<typeof chargeSchema>,
	): Effect.Effect<LicenseStateSchema.Type, StripeError> =>
		Effect.gen(function* () {
			if (!charge.disputed) return "active";
			const values = yield* readPagesFx("/v1/disputes", "disputes", {
				charge: charge.id,
			});
			if (values.length === 0) return yield* Effect.fail(source);
			let state: LicenseStateSchema.Type = "active";
			for (const value of values) {
				const dispute = yield* Effect.try({
					try: () => disputeSchema.parse(value),
					catch: () => source,
				});
				if (readReferenceFn(dispute.charge) !== charge.id)
					return yield* Effect.fail(source);
				if (dispute.status === "lost") return "inactive";
				if (
					dispute.status === "needs_response" ||
					dispute.status === "under_review" ||
					dispute.status === "warning_needs_response" ||
					dispute.status === "warning_under_review"
				)
					state = "hold";
			}
			return state;
		});
	const readPaymentFx = (
		session: z.infer<typeof sessionSchema>,
		customer: string,
	): Effect.Effect<LicenseStateSchema.Type, StripeError> =>
		Effect.gen(function* () {
			if (session.payment_status === "unpaid") return "inactive";
			// Zero-cost orders have no PaymentIntent; positive orders must retain their payment evidence.
			if (session.payment_intent === null) {
				if (session.amount_total === 0) return "active";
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
			if (payment.status !== "succeeded") return "inactive";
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
				return "inactive";
			return yield* readDisputesFx(charge);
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
	const service: StripeCatalog & StripeLicenseSource = {
		readLicensesFx: Effect.fn("readStripeLicensesFx")(
			function* (customer) {
				const sessions = yield* readSessionsFx(customer);
				const purchases: {
					readonly id: string;
					readonly products: readonly string[];
				}[] = [];
				const productIds = new Set<string>();
				for (const session of sessions) {
					if ((yield* readPaymentFx(session, customer)) === "inactive") continue;
					const purchased = yield* readItemProductsFx(session);
					for (const product of purchased) productIds.add(product);
					purchases.push({
						id: session.id,
						products: purchased,
					});
				}
				const products = yield* readProductsFx([
					...productIds,
				]);
				const projected = new Map<string, z.infer<typeof ownedProductSchema> | undefined>();
				for (const [id, value] of products) {
					const product = yield* readProductFx(value);
					projected.set(id, product?.product);
				}
				const licenses = new Map<string, LicenseSchema.Type>();
				for (const purchase of purchases) {
					for (const productId of purchase.products) {
						const product = projected.get(productId);
						// Services need explicit offer terms; they cannot become permanent through an absent expiry.
						if (product === undefined || product.kind !== "serapack") continue;
						const license = yield* Effect.try({
							try: () =>
								LicenseSchema.parse({
									license: product.license,
									product: product.id,
									purchase: purchase.id,
									pack: product.pack,
								}),
							catch: () => source,
						});
						licenses.set(
							JSON.stringify([
								purchase.id,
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
		readOutcomesFx: Effect.fn("readStripeOutcomesFx")(
			function* (customer) {
				const sessions = yield* readSessionsFx(customer);
				const purchases: {
					readonly state: LicenseStateSchema.Type;
					readonly products: readonly string[];
				}[] = [];
				const productIds = new Set<string>();
				for (const session of sessions) {
					const state = yield* readPaymentFx(session, customer);
					// Inactive purchases still identify what was refunded or lost.
					const products = yield* readItemProductsFx(session);
					for (const product of products) productIds.add(product);
					purchases.push({
						state,
						products,
					});
				}
				const values = yield* readProductsFx([
					...productIds,
				]);
				const codes = new Map<string, string>();
				for (const [id, value] of values) {
					const product = yield* Effect.try({
						try: () => recordedProductSchema.parse(value),
						catch: () => source,
					});
					const code = product.metadata.license;
					codes.set(
						id,
						code === undefined || code.trim().length === 0 ? "unknown" : code,
					);
				}
				const outcomes: LicenseOutcomeSchema.Type[] = [];
				for (const purchase of purchases) {
					for (const product of purchase.products) {
						const outcome = yield* Effect.try({
							try: () =>
								LicenseOutcomeSchema.parse({
									product,
									license: codes.get(product),
									state: purchase.state,
								}),
							catch: () => source,
						});
						outcomes.push(outcome);
					}
				}
				return resolveLicenseOutcomesFn(outcomes);
			},
			Effect.timeoutOrElse({
				duration: 15_000,
				orElse: () => Effect.fail(unavailable),
			}),
		),
	};
	return service;
});
