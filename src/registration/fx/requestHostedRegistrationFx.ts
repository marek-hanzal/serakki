import { Effect } from "effect";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { RegistrationError } from "../error/RegistrationError";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";
import type { RegistrationAcceptance } from "../service/RegistrationAcceptance";
import type { RegisteredRouter } from "@tanstack/react-router";

/** The signed checkbox time follows the managed registration link to verified account settlement. */
export const requestHostedRegistrationFx = Effect.fn("requestHostedRegistrationFx")(function* ({
	router,
	auth,
	acceptance,
	input,
	myOrigin,
	apiOrigin,
	signal,
}: requestHostedRegistrationFx.Props) {
	if (!myOrigin || !apiOrigin)
		return yield* Effect.fail(
			new RegistrationError({
				reason: "unavailable",
			}),
		);
	const receipt = yield* acceptance.issueFx({
		email: input.email,
	});
	const destination =
		input.return === undefined
			? undefined
			: yield* resolveAuthReturnFx({
					router,
					value: input.return,
					origins: [
						myOrigin,
					],
					fallback: new URL(
						router.buildLocation({
							to: "/register/ready",
						}).href,
						myOrigin,
					).href,
				});
	const callback = new URL("/api/registration/callback", apiOrigin);
	if (destination !== undefined) callback.searchParams.set("return", destination);
	const callbackURL = callback.href;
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
				errorCallbackURL: callbackURL,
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
		readonly router: RegisteredRouter;
		readonly auth: HostedAuth;
		readonly acceptance: RegistrationAcceptance;
		readonly input: RegistrationRequestSchema.Type;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly signal: AbortSignal;
	}
}
