import { Schema } from "effect";
import * as Transferable from "effect/workers/Transferable";

export const ImageProcessingOutput = Schema.Struct({
	bytes: Transferable.Uint8Array,
	width: Schema.Number,
	height: Schema.Number,
});
export type ImageProcessingOutput = typeof ImageProcessingOutput.Type;
