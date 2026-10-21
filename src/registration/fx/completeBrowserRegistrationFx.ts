import { registrationCompleteFn } from "~/registration/serverfn/registrationCompleteFn";
import { Effect } from "effect";
import { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { RegistrationError } from "~/registration/error/RegistrationError";
/** Own transport through decoding; only a decoded successful response admits the verified account. */
export const completeBrowserRegistrationFx = Effect.fn("completeBrowserRegistrationFx")(function* ({
	fetchFn = fetch,
}: {
	readonly fetchFn?: typeof fetch;
}) {
	const controller = new AbortController();
	const unavailable = new RegistrationError({
		reason: "unavailable",
	});
	return yield* Effect.tryPromise({
		try: async () => {
			const value = await registrationCompleteFn({
				fetch: fetchFn,
				signal: controller.signal,
			});
			if (value instanceof Response) {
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
		Effect.ensuring(Effect.sync(() => controller.abort())),
	);
});
