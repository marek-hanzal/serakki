import type { MaterialBakeRequest } from "~/image-processing/schema/MaterialBakeRequest";
import type { MaterialBakeOutput } from "~/image-processing/schema/MaterialBakeOutput";
import { Context, type Effect } from "effect";
import type { ImageProcessingError } from "../error/ImageProcessingError";
import type { ImageProcessingOutput } from "../schema/ImageProcessingOutput";
import type { ImageProcessingRequest } from "../schema/ImageProcessingRequest";

export namespace ImageProcessing {
	export interface BakeRequest extends Omit<MaterialBakeRequest, "inputs"> {
		readonly inputs: ReadonlyArray<{
			readonly channel: MaterialBakeRequest["inputs"][number]["channel"];
			readonly bytes: Uint8Array;
		}>;
	}
	export interface Request extends Omit<ImageProcessingRequest, "bytes"> {
		readonly bytes: Uint8Array;
	}
}

export class ImageProcessing extends Context.Service<
	ImageProcessing,
	{
		readonly bakeMaterialFx: (
			request: ImageProcessing.BakeRequest,
		) => Effect.Effect<MaterialBakeOutput, ImageProcessingError>;
		readonly processFx: (
			request: ImageProcessing.Request,
		) => Effect.Effect<ImageProcessingOutput, ImageProcessingError>;
	}
>()("ImageProcessing") {}
