import { z } from "zod";

/**
 * Required human-readable text describing a configuration entity.
 */
export const DescriptionSchema = z.string().trim().min(1).meta({
	id: "DescriptionSchema",
	description: "A required non-empty configuration description.",
});
