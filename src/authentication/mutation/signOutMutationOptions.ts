import { mutationOptions } from "@tanstack/react-query";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "../error/HostedAuthError";
import type { BrowserAuth } from "../type/BrowserAuth";

export const signOutMutationOptions = mutationOptions<
	void,
	Cause.Cause<HostedAuthError>,
	{
		readonly signOutFx: BrowserAuth["signOutFx"];
		readonly signal: AbortSignal;
	}
>({
	mutationKey: [
		"authentication",
		"sign-out",
	],
	gcTime: 0,
	retry: false,
	networkMode: "always",
	throwOnError: (cause) => {
		const failure = readExactCauseFailureFn(cause);
		return !(Option.isSome(failure) && failure.value instanceof HostedAuthError);
	},
	mutationFn: async ({ signOutFx, signal }) => {
		const exit = await Effect.runPromiseExit(signOutFx, {
			signal,
		});
		if (Exit.isFailure(exit)) throw exit.cause;
	},
});
