import { readLicenseStatusFn } from "~/license/fn/readLicenseStatusFn";
import type { UserLicenseSchema } from "~/license/schema/UserLicenseSchema";

/** My displays every assigned start, but only a still-future end within the next 72 hours. */
export const readMyLicenseFn = (grant: UserLicenseSchema.Type | undefined, now: number) => {
	const status = grant === undefined ? "missing" : readLicenseStatusFn(grant, now);
	const end = grant?.to?.getTime();
	return {
		status,
		from: grant?.from ?? null,
		to:
			end !== undefined && end > now && end - now <= 3 * 24 * 60 * 60 * 1000
				? (grant?.to ?? null)
				: null,
	} as const;
};
