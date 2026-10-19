import { createHash } from "node:crypto";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import { postStripeFormFx } from "./postStripeFormFx";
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
			const value = yield* postStripeFormFx({
				key: props.key,
				path: "customers",
				body,
				idempotencyKey: key,
				fetchFn,
				until,
			});
			return yield* Effect.try({
				try: () => customerSchema.parse(value).id,
				catch: () => source,
			});
		}),
	};
	return customer;
});
