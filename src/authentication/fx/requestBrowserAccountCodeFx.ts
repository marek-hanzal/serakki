import { authLoginFn } from "~/authentication/serverfn/authLoginFn";
import { registrationRequestFn } from "~/registration/serverfn/registrationRequestFn";
import { Effect } from "effect";
import { type RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { type LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
/** Code requests settle at headers; account completion owns its separate body lifetime. */
export const requestBrowserAccountCodeFx = Effect.fn("requestBrowserAccountCodeFx")(function* ({
	request,
	fetchFn = fetch,
}: {
	readonly request:
		| {
				readonly type: "login";
				readonly input: LoginRequestSchema.Type;
		  }
		| {
				readonly type: "registration";
				readonly input: RegistrationRequestSchema.Type;
		  };
	readonly fetchFn?: typeof fetch;
}) {
	const unavailable = new HostedAuthError({
		reason: "unavailable",
	});
	return yield* Effect.tryPromise({
		try: (signal) =>
			request.type === "login"
				? authLoginFn({
						data: request.input,
						fetch: fetchFn,
						signal,
					})
				: registrationRequestFn({
						data: request.input,
						fetch: fetchFn,
						signal,
					}),
		catch: () => unavailable,
	}).pipe(
		Effect.timeoutOrElse({
			duration: 15_000,
			orElse: () => Effect.fail(unavailable),
		}),
	);
});
