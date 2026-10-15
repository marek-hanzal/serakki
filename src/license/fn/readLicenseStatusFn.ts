import type { LicenseGrantSchema } from "../schema/LicenseGrantSchema";

/** Starts are inclusive and ends exclusive; null bounds never restrict access. */
export const readLicenseStatusFn = (
	{ from, to }: Pick<LicenseGrantSchema.Type, "from" | "to">,
	now: number,
): "scheduled" | "active" | "expired" => {
	if (from !== null && from.getTime() > now) return "scheduled";
	if (to !== null && to.getTime() <= now) return "expired";
	return "active";
};
