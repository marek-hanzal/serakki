import opus from "@audio/encode-opus";
import { Effect } from "effect";
import { readAudioTrimFn } from "../fn/readAudioTrimFn";
import type { AudioProcessingRequest } from "../schema/AudioProcessingRequest";

/**
 * Worker-local CPU work: the browser host must terminate the worker to interrupt a WASM call.
 * The worker never decodes source formats. Without an edge trim the validated original
 * Ogg/Opus bytes are kept unchanged; otherwise libopus re-encodes the trimmed PCM.
 */
export const processAudioFx = Effect.fn("processAudioFx")(function* (
	request: AudioProcessingRequest,
) {
	const frames = request.channels[0]?.length ?? 0;
	if (
		request.channels.length < 1 ||
		request.channels.length > 2 ||
		frames === 0 ||
		request.channels.some((channel) => channel.length !== frames)
	)
		return yield* Effect.fail(new Error("Audio must contain equally long mono or stereo PCM."));
	if (request.channels.some((channel) => channel.some((sample) => !Number.isFinite(sample))))
		return yield* Effect.fail(new Error("Audio PCM contains non-finite samples."));
	const trim = readAudioTrimFn(request.channels);
	if (request.original !== undefined && trim.start === 0 && trim.end === frames)
		return request.original;
	return yield* Effect.acquireUseRelease(
		Effect.tryPromise(() =>
			opus({
				sampleRate: 48_000,
				channels: request.channels.length,
				bitrate: 128,
				application: "audio",
				complexity: 10,
			}),
		),
		(encoder) =>
			Effect.try(() => {
				const parts: Uint8Array[] = [];
				for (let offset = trim.start; offset < trim.end; offset += 48_000)
					parts.push(
						encoder.encode(
							request.channels.map((channel) =>
								channel.subarray(offset, Math.min(offset + 48_000, trim.end)),
							),
						),
					);
				parts.push(encoder.flush());
				const output = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
				let offset = 0;
				for (const part of parts) {
					output.set(part, offset);
					offset += part.length;
				}
				return output;
			}),
		(encoder) => Effect.sync(() => encoder.free()),
	);
});
