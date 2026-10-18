import { createHmac, timingSafeEqual } from "node:crypto";
import { Clock, Effect } from "effect";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import { readBoundedCloudRequestFx } from "~/application-backend/fx/readBoundedCloudRequestFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { StripeLicenseSource } from "../service/StripeLicenseSource";
import { syncStripeLicensesFx } from "./syncStripeLicensesFx";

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
const events = new Set([
	"checkout.session.completed",
	"checkout.session.async_payment_succeeded",
	"checkout.session.async_payment_failed",
]);

/** Verified events select only a mapped Customer; the lock and fresh Stripe snapshot own every license decision. */
export const handleStripeWebhookFx = Effect.fn("handleStripeWebhookFx")(function* ({
	request,
	secret,
	database,
	source,
}: {
	readonly request: Request;
	readonly secret?: string;
	readonly database: Kysely<Database>;
	readonly source: StripeLicenseSource;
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
	const body = yield* readBoundedCloudRequestFx({
		request,
		maxBytes: 1_048_576,
	}).pipe(Effect.result);
	if (body._tag === "Failure")
		return new Response("Invalid webhook body.", {
			status: body.failure.reason === "limit" ? 413 : 400,
			headers,
		});
	const bytes = yield* Effect.tryPromise(() => body.success.arrayBuffer()).pipe(Effect.result);
	if (bytes._tag === "Failure")
		return new Response("Invalid webhook body.", {
			status: 400,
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
	if (!events.has(event.success.type))
		return Response.json(
			{
				received: true,
			},
			{
				headers,
			},
		);
	const session = sessionSchema.safeParse(event.success.data.object);
	if (!session.success)
		return new Response("Invalid Checkout event.", {
			status: 400,
			headers,
		});
	if (session.data.mode !== "payment" || session.data.customer === null)
		return Response.json(
			{
				received: true,
			},
			{
				headers,
			},
		);
	const customer =
		typeof session.data.customer === "string"
			? session.data.customer
			: session.data.customer.id;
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
		yield* syncStripeLicensesFx({
			database,
			source,
			customer,
		});
	}).pipe(Effect.result);
	if (refreshed._tag === "Failure")
		return new Response("License synchronization is unavailable.", {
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
