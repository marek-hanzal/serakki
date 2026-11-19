import { readFile } from "node:fs/promises";
import * as NodeWorkerRunner from "@effect/platform-node/NodeWorkerRunner";
import { Effect, Layer } from "effect";
import * as RpcServer from "effect/rpc/RpcServer";
import { createImageWorkerLayerFx } from "~studio/image-processing/fx/createImageWorkerLayerFx";
import { ImageCodecFiles } from "~studio/image-processing/constant/ImageCodecFiles";
import { ImageProcessingRpc } from "~studio/image-processing/schema/ImageProcessingRpc";

const handlers = createImageWorkerLayerFx((codec) =>
	Effect.tryPromise({
		try: async () =>
			Uint8Array.from(await readFile(new URL(import.meta.resolve(ImageCodecFiles[codec])))),
		catch: (cause) =>
			new Error(`Image codec ${codec} could not be loaded.`, {
				cause,
			}),
	}),
);
RpcServer.layer(ImageProcessingRpc).pipe(
	Layer.provide(handlers),
	Layer.provide(RpcServer.layerProtocolWorkerRunner),
	Layer.provide(NodeWorkerRunner.layer),
	Layer.launch,
	Effect.runFork,
);
