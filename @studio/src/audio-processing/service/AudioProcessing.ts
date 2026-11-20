import { Context, type Effect } from "effect";
import type { AudioProcessingError } from "../error/AudioProcessingError";

export namespace AudioProcessing {
	export interface Request {
		/** Planar, finite, equally long mono/stereo PCM at 48 kHz. */
		readonly channels: ReadonlyArray<Float32Array>;
		/** Validated canonical Ogg/Opus bytes may survive an import without another lossy encode. */
		readonly original?: Uint8Array;
	}
}

/**
 * CPU preparation of already decoded PCM for newly imported audio. Container/codec
 * decoding and import admission belong to `audio-authoring` and `resource-authoring`;
 * repository writes and resource identity stay with the Project Repository. Stored
 * resources and playback never use this capability.
 */
export class AudioProcessing extends Context.Service<
	AudioProcessing,
	{
		readonly processFx: (
			request: AudioProcessing.Request,
		) => Effect.Effect<Uint8Array<ArrayBuffer>, AudioProcessingError>;
	}
>()("AudioProcessing") {}
