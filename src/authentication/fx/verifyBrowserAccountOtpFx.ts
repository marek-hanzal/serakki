import { Effect } from "effect";
import { z } from "zod";
import { authVerifyOtpFn } from "~/authentication/serverfn/authVerifyOtpFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { type AccountOtpRequestSchema } from "~/authentication/schema/AccountOtpRequestSchema";
/** Verification is never retried: native Auth may already have consumed the credential. */
export const verifyBrowserAccountOtpFx = Effect.fn("verifyBrowserAccountOtpFx")(function* (
	input: AccountOtpRequestSchema.Type,
) {
	const controller = new AbortController();
	const unavailable = new HostedAuthError({
		reason: "unavailable",
	});
	return yield* Effect.tryPromise({
		try: async () => {
			const response = await authVerifyOtpFn({
				data: input,
				signal: controller.signal,
			});
			if (!response.ok) {
				if (response.status === 409)
					throw new HostedAuthError({
						reason: "overcrowded",
					});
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
		catch: (cause) => (cause instanceof HostedAuthError ? cause : unavailable),
	}).pipe(
		Effect.timeoutOrElse({
			duration: 15_000,
			orElse: () => Effect.fail(unavailable),
		}),
		Effect.ensuring(Effect.sync(() => controller.abort())),
	);
});
