import { mutationOptions } from "@tanstack/react-query";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationError } from "../error/RegistrationError";
import { requestBrowserRegistrationFx } from "../fx/requestBrowserRegistrationFx";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";

export const registrationMutationOptions = mutationOptions<
	void,
	Cause.Cause<RegistrationError>,
	{
		readonly input: RegistrationRequestSchema.Type;
		readonly signal: AbortSignal;
	}
>({
	mutationKey: [
		"registration",
		"request-link",
	],
	gcTime: 0,
	retry: false,
	networkMode: "always",
	throwOnError: (cause) => {
		const failure = readExactCauseFailureFn(cause);
		return !(Option.isSome(failure) && failure.value instanceof RegistrationError);
	},
	mutationFn: async ({ input, signal }) => {
		const exit = await Effect.runPromiseExit(
			requestBrowserRegistrationFx({
				input,
			}),
			{
				signal,
			},
		);
		if (Exit.isFailure(exit)) throw exit.cause;
	},
});
