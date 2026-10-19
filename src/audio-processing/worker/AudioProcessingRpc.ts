import { Schema } from "effect";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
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

export const AudioProcessingRpc = RpcGroup.make(
	Rpc.make("Ready", {
		success: Schema.Void,
	}),
	Rpc.make("Process", {
		payload: AudioProcessingRequest,
		success: Transferable.Uint8Array,
		error: Schema.String,
	}),
);
