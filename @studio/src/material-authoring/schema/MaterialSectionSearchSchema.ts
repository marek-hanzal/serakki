import { z } from "zod";
import { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";

/** An unknown section falls back to the route default instead of rejecting the location. */
export const MaterialSectionSearchSchema = z.object({
	section: z
		.enum(MaterialSectionOptions.map(({ value }) => value))
		.optional()
		.catch(undefined),
});
