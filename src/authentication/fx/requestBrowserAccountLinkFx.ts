import { Effect } from "effect";
import type { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { HostedAuthError } from "../error/HostedAuthError";
import type { LoginRequestSchema } from "../schema/LoginRequestSchema";

/** Link requests settle at headers; account completion owns its separate body lifetime. */
export const requestBrowserAccountLinkFx = Effect.fn("requestBrowserAccountLinkFx")(function* ({
	apiUrl,
	request,
	fetchFn = fetch,
}: {
	readonly apiUrl: string | undefined;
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
	if (!apiUrl) return yield* Effect.fail(unavailable);
	const path = request.type === "login" ? "/auth/login" : "/registration";
	return yield* Effect.tryPromise({
		try: (signal) =>
			fetchFn(`${apiUrl.replace(/\/$/, "")}${path}`, {
				method: "POST",
				credentials: "include",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(request.input),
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
