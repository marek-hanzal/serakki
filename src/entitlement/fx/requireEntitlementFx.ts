import { Effect } from "effect";
import { EntitlementError } from "../error/EntitlementError";
import type { EntitlementSchema } from "../schema/EntitlementSchema";

/** Checks current SQL grants, never session claims or the Stripe API. */
export const requireEntitlementFx = Effect.fn("requireEntitlementFx")(function* (
	readFx: Effect.Effect<readonly EntitlementSchema.Type[], unknown>,
	feature: string,
) {
	const grants = yield* readFx.pipe(
		Effect.mapError(
			() =>
				new EntitlementError({
					reason: "unavailable",
				}),
		),
	);
	if (!grants.some((grant) => grant.feature === feature))
		return yield* Effect.fail(
			new EntitlementError({
				reason: "forbidden",
			}),
		);
});
