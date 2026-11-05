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
				"emissive",
				"glow",
			]),
			bytes: Transferable.Uint8Array,
		}),
	),
	emissiveRadius: Schema.optionalKey(Schema.Number),
	glowRadius: Schema.optionalKey(Schema.Number),
});
export type MaterialBakeRequest = typeof MaterialBakeRequest.Type;
