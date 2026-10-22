import { Effect } from "effect";
import { requestBrowserAccountCodeFx } from "~/authentication/fx/requestBrowserAccountCodeFx";
import { RegistrationError } from "../error/RegistrationError";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";

/** Sending a code is finite transport; account completion remains a separate operation. */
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
	const response = yield* requestBrowserAccountCodeFx({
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
	if (response.status === 423)
		return yield* Effect.fail(
			new RegistrationError({
				reason: "overcrowded",
			}),
		);
	if (!response.ok) return yield* Effect.fail(unavailable);
});
