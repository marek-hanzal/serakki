import { z } from "zod";

import { MaterialSchema } from "./MaterialSchema";
import { CounterInputSchema } from "./CounterInputSchema";

/** Production commits material ownership and exact Counter payments at start. */
export const InputSchema = z
	.discriminatedUnion("type", [
		MaterialSchema,
		CounterInputSchema,
	])
	.meta({
		id: "InputSchema",
		description: "A delivered material or Counter payment required by a Line's Production use.",
	});

export type InputSchema = typeof InputSchema;

export namespace InputSchema {
	export type Type = z.infer<InputSchema>;
}
