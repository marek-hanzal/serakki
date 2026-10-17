import { mutationOptions } from "@tanstack/react-query";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "../error/HostedAuthError";
import { requestBrowserLoginFx } from "../fx/requestBrowserLoginFx";
import type { LoginRequestSchema } from "../schema/LoginRequestSchema";

export const loginMutationOptions = mutationOptions<
	void,
	Cause.Cause<HostedAuthError>,
	{
		readonly input: LoginRequestSchema.Type;
		readonly signal: AbortSignal;
	}
>({
	mutationKey: [
		"authentication",
		"login",
	],
	gcTime: 0,
	retry: false,
	networkMode: "always",
	throwOnError: (cause) => {
		const failure = readExactCauseFailureFn(cause);
		return !(Option.isSome(failure) && failure.value instanceof HostedAuthError);
	},
	mutationFn: async ({ input, signal }) => {
		const exit = await Effect.runPromiseExit(
			requestBrowserLoginFx({
				input,
			}),
			{
				signal,
			},
		);
		if (Exit.isFailure(exit)) throw exit.cause;
	},
});
