import { MaterialBakeRequest } from "~studio/image-processing/schema/MaterialBakeRequest";
import { MaterialBakeOutput } from "~studio/image-processing/schema/MaterialBakeOutput";
import { Schema } from "effect";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

import { ImageProcessingRequest } from "~studio/image-processing/schema/ImageProcessingRequest";
import { ImageProcessingOutput } from "~studio/image-processing/schema/ImageProcessingOutput";

export const ImageProcessingRpc = RpcGroup.make(
	Rpc.make("BakeMaterial", {
		payload: MaterialBakeRequest,
		success: MaterialBakeOutput,
		error: Schema.String,
	}),
	Rpc.make("Ready", {
		success: Schema.Void,
	}),
	Rpc.make("Process", {
		payload: ImageProcessingRequest,
		success: ImageProcessingOutput,
		error: Schema.String,
	}),
);
