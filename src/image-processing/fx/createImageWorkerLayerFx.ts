import { Effect, Semaphore } from "effect";
import { createImageCodecFx } from "./createImageCodecFx";
import type { ImageCodec } from "../worker/ImageCodecFiles";
import { ImageProcessingRpc } from "../worker/ImageProcessingRpc";

export const createImageWorkerLayerFx = (
	loadWasmFx: (codec: ImageCodec) => Effect.Effect<Uint8Array<ArrayBuffer>, Error>,
) =>
	ImageProcessingRpc.toLayer(
		Effect.gen(function* () {
			const processFx = yield* createImageCodecFx(loadWasmFx);
			const gate = yield* Semaphore.make(1);
			return {
				Ready: () => Effect.void,
				Process: (request) =>
					gate
						.withPermits(1)(processFx(request))
						.pipe(
							Effect.mapError((cause) =>
								cause instanceof Error ? cause.message : String(cause),
							),
						),
			};
		}),
	);
