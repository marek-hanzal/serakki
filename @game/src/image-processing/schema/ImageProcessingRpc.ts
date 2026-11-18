import { MaterialBakeRequest } from "~/image-processing/schema/MaterialBakeRequest";
import { MaterialBakeOutput } from "~/image-processing/schema/MaterialBakeOutput";
import { Schema } from "effect";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

import { ImageProcessingRequest } from "~/image-processing/schema/ImageProcessingRequest";
import { ImageProcessingOutput } from "~/image-processing/schema/ImageProcessingOutput";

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
