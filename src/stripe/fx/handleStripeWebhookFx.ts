import { createHmac, timingSafeEqual } from "node:crypto";
import { Clock, Effect } from "effect";
import type { Kysely } from "kysely";
import { z } from "zod";
import { match } from "ts-pattern";
import type { Database } from "~/database/type/Database";
import { withBoundedCloudRequestFx } from "~/application-backend/fx/withBoundedCloudRequestFx";
import { RequestBodyError } from "~/application-backend/error/RequestBodyError";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { StripeEntitlementSource } from "../service/StripeEntitlementSource";
import { syncStripeEntitlementsFx } from "./syncStripeEntitlementsFx";
import type { PurchaseContracts } from "~/purchase-contract/service/PurchaseContracts";

const headers = {
	"Cache-Control": "no-store",
	"Referrer-Policy": "no-referrer",
	"X-Content-Type-Options": "nosniff",
};
const eventSchema = z.looseObject({
	id: IdSchema,
	object: z.literal("event"),
	type: z.string(),
	data: z.looseObject({
		object: z.unknown(),
	}),
});
const sessionSchema = z.looseObject({
	object: z.literal("checkout.session"),
	mode: z.enum([
		"payment",
		"setup",
		"subscription",
	]),
	customer: z
		.union([
			IdSchema,
			z.looseObject({
				id: IdSchema,
			}),
		])
		.nullable(),
});
const checkoutEvents = new Set([
	"checkout.session.completed",
	"checkout.session.async_payment_succeeded",
	"checkout.session.async_payment_failed",
]);

const chargeEvents = new Set([
	"charge.refunded",
]);
const disputeEvents = new Set([
	"charge.dispute.created",
	"charge.dispute.updated",
	"charge.dispute.closed",
	"charge.dispute.funds_reinstated",
	"charge.dispute.funds_withdrawn",
]);
const refundEvents = new Set([
	"refund.created",
	"refund.updated",
	"refund.failed",
]);
const referenceSchema = z.union([
	IdSchema,
	z.looseObject({
		id: IdSchema,
	}),
]);
const chargeEventSchema = z.looseObject({
	object: z.literal("charge"),
	customer: referenceSchema.nullable(),
});
const disputeEventSchema = z.looseObject({
	object: z.literal("dispute"),
	charge: referenceSchema,
});
const refundEventSchema = z.looseObject({
	object: z.literal("refund"),
	charge: referenceSchema.nullable(),
	payment_intent: referenceSchema.nullable(),
});
const readReferenceFn = (value: z.infer<typeof referenceSchema> | null): string | null =>
	typeof value === "string" || value === null ? value : value.id;

/** Verified events select only a mapped Customer; the lock and fresh Stripe snapshot own every entitlement decision. */
export const handleStripeWebhookFx = Effect.fn("handleStripeWebhookFx")(function* ({
	request,
	secret,
	database,
	source,
	contracts,
}: {
	readonly request: Request;
	readonly secret?: string;
	readonly database: Kysely<Database>;
	readonly source: StripeEntitlementSource;
	readonly contracts: Pick<PurchaseContracts, "confirmFx">;
}) {
	if (request.method !== "POST")
		return new Response(null, {
			status: 405,
			headers: {
				...headers,
				Allow: "POST",
			},
		});
	if (!secret)
		return new Response("Stripe webhook is unavailable.", {
			status: 503,
			headers,
		});
	const bytes = yield* withBoundedCloudRequestFx({
		request,
		maxBytes: 1_048_576,
		handleRequestFn: (incoming) => incoming.arrayBuffer(),
	}).pipe(Effect.result);
	if (bytes._tag === "Failure")
		return new Response("Invalid webhook body.", {
			status:
				bytes.failure instanceof RequestBodyError && bytes.failure.reason === "limit"
					? 413
					: 400,
			headers,
		});
	const now = yield* Clock.currentTimeMillis;
	const verified = yield* Effect.try(() => {
		const parts = (request.headers.get("stripe-signature") ?? "").split(",");
		const timestamps = parts
			.filter((part) => part.startsWith("t="))
			.map((part) => part.slice(2));
		const timestamp = timestamps[0];
		if (
			timestamps.length !== 1 ||
			timestamp === undefined ||
			!/^\d+$/.test(timestamp) ||
			Math.abs(now / 1000 - Number(timestamp)) > 300
		)
			return false;
		const expected = createHmac("sha256", secret)
			.update(`${timestamp}.`)
			.update(Buffer.from(bytes.success))
			.digest();
		return parts
			.filter((part) => part.startsWith("v1="))
			.some((part) => {
				const hex = part.slice(3);
				return (
					/^[a-f0-9]{64}$/i.test(hex) &&
					timingSafeEqual(expected, Buffer.from(hex, "hex"))
				);
			});
	}).pipe(Effect.result);
	if (verified._tag === "Failure" || !verified.success)
		return new Response("Invalid webhook signature.", {
			status: 400,
			headers,
		});
	// JSON decoding happens only after the exact delivered bytes have passed signature admission.
	const event = yield* Effect.try(() =>
		eventSchema.parse(
			JSON.parse(
				new TextDecoder("utf-8", {
					fatal: true,
				}).decode(bytes.success),
			),
		),
	).pipe(Effect.result);
	if (event._tag === "Failure")
		return new Response("Invalid webhook event.", {
			status: 400,
			headers,
		});
	const type = event.success.type;
	const checkout = checkoutEvents.has(type);
	const charge = chargeEvents.has(type);
	const dispute = disputeEvents.has(type);
	const refund = refundEvents.has(type);
	// biome-ignore lint/plugin/review-if-heavy-block: The four event families have distinct handling and are admitted before inspecting the provider payload.
	if (!checkout && !charge && !dispute && !refund)
		return Response.json(
			{
				received: true,
			},
			{
				headers,
			},
		);
	const payload = event.success.data.object;
	const identity = match({
		checkout,
		charge,
		dispute,
	})
		.with(
			{
				checkout: true,
			},
			() => sessionSchema.safeParse(payload),
		)
		.with(
			{
				charge: true,
			},
			() => chargeEventSchema.safeParse(payload),
		)
		.with(
			{
				dispute: true,
			},
			() => disputeEventSchema.safeParse(payload),
		)
		.otherwise(() => refundEventSchema.safeParse(payload));
	if (!identity.success)
		return new Response("Invalid payment event.", {
			status: 400,
			headers,
		});
	const object = identity.data;
	if (object.object === "checkout.session" && object.mode !== "payment")
		return Response.json(
			{
				received: true,
			},
			{
				headers,
			},
		);
	// Payment reads here resolve only immutable identity; snapshot evaluation starts after the Customer lock.
	const resolved = yield* Effect.gen(function* () {
		if (object.object === "checkout.session" || object.object === "charge")
			return readReferenceFn(object.customer);
		const charge = readReferenceFn(object.charge);
		if (charge !== null)
			return yield* source.readPaymentCustomerFx({
				object: "charge",
				id: charge,
			});
		const payment = object.object === "refund" ? readReferenceFn(object.payment_intent) : null;
		if (payment === null) return null;
		return yield* source.readPaymentCustomerFx({
			object: "payment_intent",
			id: payment,
		});
	}).pipe(Effect.result);
	if (resolved._tag === "Failure")
		return new Response("Entitlement synchronization is unavailable.", {
			status: 503,
			headers,
		});
	const customer = resolved.success;
	if (customer === null)
		return Response.json(
			{
				received: true,
			},
			{
				headers,
			},
		);

	const refreshed = yield* Effect.gen(function* () {
		const mapping = yield* Effect.tryPromise(() =>
			database
				.selectFrom("stripe")
				.select("customer")
				.where("customer", "=", customer)
				.executeTakeFirst(),
		);
		if (mapping === undefined) return;
		// Repeated and out-of-order deliveries produce a fresh observation through the same serialized owner.
		yield* syncStripeEntitlementsFx({
			database,
			source,
			customer,
			contracts,
		});
	}).pipe(Effect.result);
	if (refreshed._tag === "Failure")
		return new Response("Entitlement synchronization is unavailable.", {
			status: 503,
			headers,
		});
	return Response.json(
		{
			received: true,
		},
		{
			headers,
		},
	);
});
