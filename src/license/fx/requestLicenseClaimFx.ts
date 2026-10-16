import { Effect } from "effect";
import { LicenseError } from "../error/LicenseError";
import { LicenseClaimSchema } from "../schema/LicenseClaimSchema";
import { licenseClaimFn } from "../serverfn/LicenseServerFns";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export const requestLicenseClaimFx = Effect.fn("requestLicenseClaimFx")(function* ({
	license,
	fetchFn,
}: {
	readonly license: IdSchema.Type;
	readonly fetchFn: typeof fetch;
}) {
	return yield* Effect.tryPromise({
		try: async (signal) => {
			const value: unknown = await licenseClaimFn({
				data: {
					license,
				},
				fetch: fetchFn,
				signal,
			});
			if (value instanceof Response) {
				await value.body?.cancel();
				throw new Error("License claim was rejected.");
			}
			const result = LicenseClaimSchema.parse(value);
			if (result.license !== license) throw new Error("License claim identity mismatch.");
			return result;
		},
		catch: (cause) =>
			new LicenseError({
				message: "License claim could not be completed.",
				cause,
			}),
	}).pipe(
		Effect.timeoutOrElse({
			duration: 15_000,
			orElse: () =>
				Effect.fail(
					new LicenseError({
						message: "License claim timed out.",
						cause: undefined,
					}),
				),
		}),
	);
});
