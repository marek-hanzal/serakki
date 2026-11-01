import { z } from "zod";

import { MaterialSchema } from "./MaterialSchema";
import { CounterInputSchema } from "./CounterInputSchema";

/** The consumer owns material commitment; Counter payments remain exact for every consumer. */
export const InputSchema = z
	.discriminatedUnion("type", [
		MaterialSchema,
		CounterInputSchema,
	])
	.meta({
		id: "InputSchema",
		description:
			"A material requirement or exact Counter payment committed by a Line's consumer.",
	});

export type InputSchema = typeof InputSchema;

export namespace InputSchema {
	export type Type = z.infer<InputSchema>;
}
