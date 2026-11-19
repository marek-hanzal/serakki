import { bakeMaterialImagesFx } from "~studio/image-processing/fx/bakeMaterialImagesFx";
import { Effect, Semaphore } from "effect";
import { createImageCodecFx } from "./createImageCodecFx";
import type { ImageCodecFiles } from "../constant/ImageCodecFiles";
import { ImageProcessingRpc } from "../schema/ImageProcessingRpc";

export const createImageWorkerLayerFx = (
	loadWasmFx: (codec: ImageCodecFiles.Codec) => Effect.Effect<Uint8Array<ArrayBuffer>, Error>,
) =>
	ImageProcessingRpc.toLayer(
		Effect.gen(function* () {
			const processFx = yield* createImageCodecFx(loadWasmFx);
			const gate = yield* Semaphore.make(1);
			return {
				Ready: () => Effect.void,
				BakeMaterial: (request) =>
					gate
						.withPermits(1)(bakeMaterialImagesFx(request, processFx))
						.pipe(
							Effect.mapError((cause) =>
								cause instanceof Error ? cause.message : String(cause),
							),
						),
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
