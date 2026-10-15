import { userLicensesFn } from "~/license/serverfn/LicenseServerFns";
import { Effect } from "effect";
import { LicenseError } from "../error/LicenseError";

/** The admitted fetch capability owns authentication; this boundary owns cancellation and raw failures. */
export const readHttpUserLicensesFx = Effect.fn("readHttpUserLicensesFx")(
	({ fetchFn }: readHttpUserLicensesFx.Props) =>
		Effect.tryPromise({
			try: async (signal) => {
				const value = await userLicensesFn({
					fetch: fetchFn,
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(10_000),
					]),
				});
				if (value instanceof Response) {
					await value.body?.cancel();
					throw new Error(`The server operation failed (HTTP ${value.status}).`);
				}
				return value;
			},
			catch: (cause) =>
				new LicenseError({
					message: "Could not read user licenses.",
					cause,
				}),
		}),
);

export namespace readHttpUserLicensesFx {
	export interface Props {
		readonly fetchFn: typeof fetch;
	}
}
