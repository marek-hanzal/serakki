import { registrationCompleteFn } from "~/registration/serverfn/registrationCompleteFn";
import { Effect } from "effect";
import { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { RegistrationError } from "~/registration/error/RegistrationError";
/** Only a decoded successful completion response admits the verified account into the page. */
export const completeBrowserRegistrationFx = Effect.fn("completeBrowserRegistrationFx")(function* ({
	fetchFn = fetch,
}: {
	readonly fetchFn?: typeof fetch;
}) {
	const unavailable = new RegistrationError({
		reason: "unavailable",
	});
	return yield* Effect.tryPromise({
		try: async (signal) => {
			const value = await registrationCompleteFn({
				fetch: fetchFn,
				signal,
			});
			if (value instanceof Response) {
				await value.body?.cancel();
				throw new RegistrationError({
					reason: value.status === 401 ? "session" : "unavailable",
				});
			}
			return AuthenticatedUserSchema.parse(value);
		},
		catch: (cause) => {
			if (cause instanceof RegistrationError) return cause;
			if (cause instanceof Response)
				return new RegistrationError({
					reason: cause.status === 401 ? "session" : "unavailable",
				});
			return unavailable;
		},
	}).pipe(
		Effect.timeoutOrElse({
			duration: 30_000,
			orElse: () => Effect.fail(unavailable),
		}),
	);
});
