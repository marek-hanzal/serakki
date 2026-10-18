import { z } from "zod";

/** Recorded purchase outcome; access policy decides whether hold permits access. */
export const LicenseStateSchema = z.enum([
	"active",
	"hold",
	"inactive",
]);

export type LicenseStateSchema = typeof LicenseStateSchema;
export namespace LicenseStateSchema {
	export type Type = z.infer<LicenseStateSchema>;
}
