import { Effect } from "effect";
import { requestBrowserAccountLinkFx } from "~/authentication/fx/requestBrowserAccountLinkFx";
import { RegistrationError } from "../error/RegistrationError";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";

/** Sending a magic link is finite transport; account completion remains a separate operation. */
export const requestBrowserRegistrationFx = Effect.fn("requestBrowserRegistrationFx")(function* ({
	input,
	fetchFn,
}: {
	readonly input: RegistrationRequestSchema.Type;
	readonly fetchFn?: typeof fetch;
}) {
	const unavailable = new RegistrationError({
		reason: "unavailable",
	});
	const response = yield* requestBrowserAccountLinkFx({
		fetchFn,
		request: {
			type: "registration",
			input,
		},
	}).pipe(Effect.mapError(() => unavailable));
	if (response.status === 409)
		return yield* Effect.fail(
			new RegistrationError({
				reason: "exists",
			}),
		);
	if (!response.ok) return yield* Effect.fail(unavailable);
});
