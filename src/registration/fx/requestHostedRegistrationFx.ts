import { Effect } from "effect";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { RegistrationError } from "../error/RegistrationError";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";
import type { RegistrationAcceptance } from "../service/RegistrationAcceptance";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";

/** Current Terms admission precedes issuing the receipt and sending the managed registration link. */
export const requestHostedRegistrationFx = Effect.fn("requestHostedRegistrationFx")(function* ({
	auth,
	acceptance,
	input,
	termsVersion,
	myOrigin,
	apiOrigin,
	signal,
}: requestHostedRegistrationFx.Props) {
	if (input.version !== termsVersion)
		return yield* Effect.fail(
			new RegistrationError({
				reason: "terms",
			}),
		);
	if (!myOrigin || !apiOrigin)
		return yield* Effect.fail(
			new RegistrationError({
				reason: "unavailable",
			}),
		);
	const receipt = yield* acceptance.issueFx(input);
	const callbackURL = new URL("/api/registration/callback", apiOrigin).href;
	const registrationError = HostedAccountRouter.buildLocation({
		to: HostedAccountRouteDefinitions.register.path,
		search: {
			error: "link",
		},
	});
	const response = yield* auth.proxyFx(
		"sign-in/magic-link",
		new Request(new URL("/api/registration", apiOrigin), {
			signal,
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: myOrigin,
			},
			body: JSON.stringify({
				email: input.email,
				callbackURL,
				newUserCallbackURL: callbackURL,
				errorCallbackURL: new URL(registrationError.href, myOrigin).href,
			}),
		}),
	);
	return {
		receipt,
		response,
	};
});

export namespace requestHostedRegistrationFx {
	export interface Props {
		readonly auth: HostedAuth;
		readonly acceptance: RegistrationAcceptance;
		readonly input: RegistrationRequestSchema.Type;
		readonly termsVersion: string;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly signal: AbortSignal;
	}
}
