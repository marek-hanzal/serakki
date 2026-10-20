import { Context, type Effect } from "effect";
import type { ImageProcessingError } from "../error/ImageProcessingError";
import type { ImageProcessingOutput } from "../schema/ImageProcessingOutput";
import type { ImageProcessingRequest } from "../schema/ImageProcessingRequest";

export namespace ImageProcessing {
	export interface Request extends Omit<ImageProcessingRequest, "bytes"> {
		readonly bytes: Uint8Array;
	}
}

export class ImageProcessing extends Context.Service<
	ImageProcessing,
	{
		readonly processFx: (
			request: ImageProcessing.Request,
		) => Effect.Effect<ImageProcessingOutput, ImageProcessingError>;
	}
>()("ImageProcessing") {}
