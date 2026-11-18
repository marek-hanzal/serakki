import { Schema } from "effect";
import * as Transferable from "effect/workers/Transferable";

const Float32ArrayTransfer = Transferable.schema(Schema.instanceOf(Float32Array), (channel) =>
	channel.buffer instanceof ArrayBuffer
		? [
				channel.buffer,
			]
		: [],
);

export const AudioProcessingRequest = Schema.Struct({
	channels: Schema.Array(Float32ArrayTransfer),
	original: Schema.optionalKey(Transferable.Uint8Array),
});
export type AudioProcessingRequest = typeof AudioProcessingRequest.Type;
