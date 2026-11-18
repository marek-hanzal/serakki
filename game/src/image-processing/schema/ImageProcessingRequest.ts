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
		"jpeg",
		"rgba",
	]),
	inputWidth: Schema.optionalKey(Schema.Number),
	inputHeight: Schema.optionalKey(Schema.Number),
	width: Schema.optionalKey(Schema.Number),
	height: Schema.optionalKey(Schema.Number),
	fit: Schema.optionalKey(
		Schema.Literals([
			"inside",
			"contain",
			"cover",
		]),
	),
	background: Schema.optionalKey(
		Schema.Tuple([
			Schema.Number,
			Schema.Number,
			Schema.Number,
			Schema.Number,
		]),
	),
});
export type ImageProcessingRequest = typeof ImageProcessingRequest.Type;
