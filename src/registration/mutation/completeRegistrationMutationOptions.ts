import { mutationOptions } from "@tanstack/react-query";
import type { RegisteredRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";
import { RegistrationError } from "../error/RegistrationError";
import { completeBrowserRegistrationFx } from "../fx/completeBrowserRegistrationFx";

export const completeRegistrationMutationOptions = mutationOptions<
	string,
	Cause.Cause<RegistrationError>,
	{
		readonly router: RegisteredRouter;
		readonly destination: string | undefined;
		readonly origin: string;
		readonly signal: AbortSignal;
	}
>({
	mutationKey: [
		"registration",
		"complete",
	],
	gcTime: 0,
	retry: false,
	networkMode: "always",
	throwOnError: (cause) => {
		const failure = readExactCauseFailureFn(cause);
		return !(Option.isSome(failure) && failure.value instanceof RegistrationError);
	},
	mutationFn: async ({ router, destination, origin, signal }) => {
		const exit = await Effect.runPromiseExit(
			Effect.gen(function* () {
				yield* completeBrowserRegistrationFx({});
				return yield* resolveAuthReturnFx({
					router,
					value: destination,
					origins: [
						origin,
					],
					fallback: new URL(
						router.buildLocation({
							to: "/register/ready",
						}).href,
						origin,
					).href,
				});
			}),
			{
				signal,
			},
		);
		if (Exit.isFailure(exit)) throw exit.cause;
		return exit.value;
	},
});
