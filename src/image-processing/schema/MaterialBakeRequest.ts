import { Schema } from "effect";
import * as Transferable from "effect/workers/Transferable";

export const MaterialBakeRequest = Schema.Struct({
	inputs: Schema.Array(
		Schema.Struct({
			channel: Schema.Literals([
				"albedo",
				"roughness",
				"metallic",
				"specular",
				"transmissionNormal",
				"translucency",
				"thickness",
				"emissive",
				"glow",
			]),
			bytes: Transferable.Uint8Array,
		}),
	),
	transmission: Schema.optionalKey(
		Schema.Struct({
			density: Schema.Number,
			radius: Schema.Number,
			normalStrength: Schema.Number,
		}),
	),
	emissiveRadius: Schema.optionalKey(Schema.Number),
	glowRadius: Schema.optionalKey(Schema.Number),
});
export type MaterialBakeRequest = typeof MaterialBakeRequest.Type;
