import { Schema } from "effect";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Transferable from "effect/workers/Transferable";

import { AudioProcessingRequest } from "~studio/audio-processing/schema/AudioProcessingRequest";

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
