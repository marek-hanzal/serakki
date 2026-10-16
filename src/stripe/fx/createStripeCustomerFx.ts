import { createHash } from "node:crypto";
import { Clock, Effect, Schedule } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import type { StripeCustomer } from "../service/StripeCustomer";

const customerSchema = z.looseObject({
	id: IdSchema.refine((id) => id.startsWith("cus_") && id.length > 4),
	object: z.literal("customer"),
});

/** Captures server-only credentials; construction neither contacts Stripe nor requires configuration. */
export const createStripeCustomerFx = Effect.fn("createStripeCustomerFx")(function* (props: {
	readonly key?: string;
	readonly environment: string;
	readonly fetchFn?: typeof fetch;
}) {
	const fetchFn = props.fetchFn ?? fetch;
	const unavailable = new StripeError({
		reason: "unavailable",
	});
	const transient = new StripeError({
		reason: "unavailable",
	});
	const source = new StripeError({
		reason: "source",
	});
	const customer: StripeCustomer = {
		createFx: Effect.fn("createCustomerFx")(function* (user, until) {
			if (!props.key || !props.environment)
				return yield* Effect.fail(
					new StripeError({
						reason: "configuration",
					}),
				);
			const key = createHash("sha256")
				.update(
					JSON.stringify([
						"customer",
						props.environment,
						user.id,
					]),
				)
				.digest("hex");
			const body = new URLSearchParams({
				email: user.email,
			}).toString();
			const value = yield* Effect.gen(function* () {
				// Every attempt must finish inside Stripe's retained-key window, including retries.
				const now = yield* Clock.currentTimeMillis;
				if (!Number.isFinite(until) || now + 4_000 >= until)
					return yield* Effect.fail(unavailable);
				return yield* Effect.tryPromise({
					try: async (signal): Promise<unknown> => {
						const response = await fetchFn("https://api.stripe.com/v1/customers", {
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
				});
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
				try: () => customerSchema.parse(value).id,
				catch: () => source,
			});
		}),
	};
	return customer;
});
