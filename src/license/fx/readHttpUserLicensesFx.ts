import { Effect } from "effect";
import { LicenseError } from "../error/LicenseError";
import { UserLicenseSchema } from "../schema/UserLicenseSchema";

/** The admitted fetch capability owns authentication; this boundary owns cancellation and wire admission. */
export const readHttpUserLicensesFx = Effect.fn("readHttpUserLicensesFx")(
	({ apiUrl, fetchFn }: readHttpUserLicensesFx.Props) =>
		Effect.tryPromise({
			try: async (signal) => {
				const response = await fetchFn(`${apiUrl.replace(/\/$/, "")}/licenses`, {
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(10_000),
					]),
				});
				if (!response.ok) {
					await response.body?.cancel();
					throw new Error(`Licenses are unavailable (HTTP ${response.status}).`);
				}
				return UserLicenseSchema.array().parse(await response.json());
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
		readonly apiUrl: string;
		readonly fetchFn: typeof fetch;
	}
}
