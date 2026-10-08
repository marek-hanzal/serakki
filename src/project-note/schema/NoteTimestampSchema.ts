import { z } from "zod";

import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

const NoteTimestampMaxMs = 8_640_000_000_000_000;

/** Notes expose their freshness tokens as both milliseconds and calendar dates. */
export const NoteTimestampSchema = NonNegativeIntegerSchema.max(NoteTimestampMaxMs).meta({
	id: "NoteTimestampSchema",
	description: "A non-negative whole millisecond timestamp within the JavaScript Date range.",
});

export type NoteTimestampSchema = typeof NoteTimestampSchema;

export namespace NoteTimestampSchema {
	export type Type = z.infer<NoteTimestampSchema>;
}
