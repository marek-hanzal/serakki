import { z } from "zod";

import { MaterialSchema } from "./MaterialSchema";

/** A directly delivered material requirement for one Line. */
export const InputSchema = MaterialSchema.meta({
	id: "InputSchema",
	description: "A material-item input requirement for a Line.",
});

export type InputSchema = typeof InputSchema;

export namespace InputSchema {
	export type Type = z.infer<InputSchema>;
}
