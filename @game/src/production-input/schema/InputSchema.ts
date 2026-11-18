import { z } from "zod";
import { MaterialSchema } from "./MaterialSchema";

/** Production inputs consume complete disjoint material cohorts at start. */
export const InputSchema = MaterialSchema.meta({
	id: "InputSchema",
	description: "A material requirement consumed directly from the Board at Job start.",
});

export type InputSchema = typeof InputSchema;

export namespace InputSchema {
	export type Type = z.infer<InputSchema>;
}
