import { Effect } from "effect";
import { z } from "zod";
import { authVerifyOtpFn } from "../serverfn/AuthServerFns";
import { HostedAuthError } from "../error/HostedAuthError";
import type { AccountOtpRequestSchema } from "../schema/AccountOtpRequestSchema";

/** Verification is never retried: native Auth may already have consumed the credential. */
export const verifyBrowserAccountOtpFx = Effect.fn("verifyBrowserAccountOtpFx")(
	(input: AccountOtpRequestSchema.Type) => {
		const unavailable = new HostedAuthError({
			reason: "unavailable",
		});
		return Effect.tryPromise({
			try: async (signal) => {
				const response = await authVerifyOtpFn({
					data: input,
					signal,
				});
				if (!response.ok) {
					await response.body?.cancel();
					if (response.status === 400)
						return {
							valid: false,
						} as const;
					throw unavailable;
				}
				const { destination } = z
					.strictObject({
						destination: z.url(),
					})
					.parse(await response.json());
				return {
					valid: true,
					destination,
				} as const;
			},
			catch: () => unavailable,
		}).pipe(
			Effect.timeoutOrElse({
				duration: 15_000,
				orElse: () => Effect.fail(unavailable),
			}),
		);
	},
);
