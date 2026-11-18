import { Schema } from "effect";
import * as Transferable from "effect/workers/Transferable";

export const MaterialBakeOutput = Schema.Struct({
	data: Schema.Unknown,
	textures: Schema.Record(Schema.String, Transferable.Uint8Array),
});
export type MaterialBakeOutput = typeof MaterialBakeOutput.Type;
