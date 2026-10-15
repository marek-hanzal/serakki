import { Effect } from "effect";
import { requestBrowserAccountLinkFx } from "~/authentication/fx/requestBrowserAccountLinkFx";
import { RegistrationError } from "../error/RegistrationError";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";

/** Sending a magic link is finite transport; account completion remains a separate operation. */
export const requestBrowserRegistrationFx = Effect.fn("requestBrowserRegistrationFx")(function* ({
	apiUrl,
	input,
	fetchFn,
}: {
	readonly apiUrl: string | undefined;
	readonly input: RegistrationRequestSchema.Type;
	readonly fetchFn?: typeof fetch;
}) {
	const unavailable = new RegistrationError({
		reason: "unavailable",
	});
	const response = yield* requestBrowserAccountLinkFx({
		apiUrl,
		fetchFn,
		request: {
			type: "registration",
			input,
		},
	}).pipe(Effect.mapError(() => unavailable));
	if (!response.ok)
		return yield* Effect.fail(
			new RegistrationError({
				reason: response.status === 409 ? "terms" : "unavailable",
			}),
		);
});
