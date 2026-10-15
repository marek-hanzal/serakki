import { Effect } from "effect";
import { HostedAuthError } from "../error/HostedAuthError";
import type { LoginRequestSchema } from "../schema/LoginRequestSchema";
import { requestBrowserAccountLinkFx } from "./requestBrowserAccountLinkFx";

/** The public account page owns no runtime; its request fiber owns timeout and cancellation. */
export const requestBrowserLoginFx = Effect.fn("requestBrowserLoginFx")(function* ({
	apiUrl,
	input,
	fetchFn,
}: {
	readonly apiUrl: string | undefined;
	readonly input: LoginRequestSchema.Type;
	readonly fetchFn?: typeof fetch;
}) {
	const unavailable = new HostedAuthError({
		reason: "unavailable",
	});
	const response = yield* requestBrowserAccountLinkFx({
		apiUrl,
		fetchFn,
		request: {
			type: "login",
			input,
		},
	});
	if (!response.ok) return yield* Effect.fail(unavailable);
});
