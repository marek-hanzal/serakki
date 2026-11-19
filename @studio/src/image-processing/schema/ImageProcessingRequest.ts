import { Schema } from "effect";
import * as Transferable from "effect/workers/Transferable";

export const ImageProcessingRequest = Schema.Struct({
	bytes: Transferable.Uint8Array,
	format: Schema.Literals([
		"png",
		"webp",
		"avif",
		"rgba",
	]),
	output: Schema.Literals([
		"avif",
		"png",
		"rgba",
	]),
	inputWidth: Schema.optionalKey(Schema.Number),
	inputHeight: Schema.optionalKey(Schema.Number),
	width: Schema.optionalKey(Schema.Number),
	height: Schema.optionalKey(Schema.Number),
});
export type ImageProcessingRequest = typeof ImageProcessingRequest.Type;
