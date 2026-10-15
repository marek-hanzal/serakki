import { Clock, Effect } from "effect";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { RegistrationError } from "../error/RegistrationError";

import type { RegistrationAcceptance } from "../service/RegistrationAcceptance";

// jose verifies the JWT envelope; this projection retains only Serakki's business claims.
const ReceiptSchema = z
	.object({
		email: z.email(),
		version: z.iso.date(),
		at: z.iso.datetime(),
	})
	.strip();

/** A short-lived receipt carries the checkbox's version/time through Auth without trusting callback input. */
export const createRegistrationAcceptanceFx = Effect.fn("createRegistrationAcceptanceFx")(
	({ secret, issuer }: { readonly secret: string; readonly issuer: string }) =>
		Effect.sync(() => {
			const key = new TextEncoder().encode(secret);
			return {
				issueFx: ({
					email,
					version,
				}: {
					readonly email: string;
					readonly version: string;
				}) =>
					Effect.gen(function* () {
						const now = yield* Clock.currentTimeMillis;
						return yield* Effect.tryPromise({
							try: () =>
								new SignJWT({
									email: email.toLowerCase(),
									version,
									at: new Date(now).toISOString(),
								})
									.setProtectedHeader({
										alg: "HS256",
									})
									.setIssuer(issuer)
									.setAudience("serakki-registration")
									.setIssuedAt(Math.floor(now / 1000))
									.setExpirationTime(Math.floor(now / 1000) + 1800)
									.sign(key),
							catch: () =>
								new RegistrationError({
									reason: "unavailable",
								}),
						});
					}),
				readFx: (token: string | undefined, email: string) =>
					Effect.gen(function* () {
						const now = yield* Clock.currentTimeMillis;
						return yield* Effect.tryPromise({
							try: async () => {
								const { payload } = await jwtVerify(token ?? "", key, {
									algorithms: [
										"HS256",
									],
									issuer,
									audience: "serakki-registration",
									currentDate: new Date(now),
								});
								const receipt = ReceiptSchema.parse(payload);
								if (receipt.email !== email.toLowerCase())
									throw new Error("Acceptance belongs to another email.");
								return {
									version: receipt.version,
									at: new Date(receipt.at),
								};
							},
							catch: () =>
								new RegistrationError({
									reason: "acceptance",
								}),
						});
					}),
			} satisfies RegistrationAcceptance;
		}),
);
