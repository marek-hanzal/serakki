import { Effect } from "effect";
import { HostedAuthError } from "../error/HostedAuthError";
import { UnknownAccountError } from "../error/UnknownAccountError";
import type { LoginRequestSchema } from "../schema/LoginRequestSchema";
import { requestBrowserAccountCodeFx } from "./requestBrowserAccountCodeFx";

/** The public account page owns no runtime; its request fiber owns timeout and cancellation. */
export const requestBrowserLoginFx = Effect.fn("requestBrowserLoginFx")(function* ({
	input,
	fetchFn,
}: {
	readonly input: LoginRequestSchema.Type;
	readonly fetchFn?: typeof fetch;
}) {
	const unavailable = new HostedAuthError({
		reason: "unavailable",
	});
	const response = yield* requestBrowserAccountCodeFx({
		fetchFn,
		request: {
			type: "login",
			input,
		},
	});
	if (response.status === 404) return yield* Effect.fail(new UnknownAccountError());
	if (!response.ok) return yield* Effect.fail(unavailable);
});
