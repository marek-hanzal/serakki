import { Effect } from "effect";
import { AudioProcessingError } from "~studio/audio-processing/error/AudioProcessingError";
import { withBrowserAudioProcessingFx } from "~studio/audio-processing/fx/withBrowserAudioProcessingFx";
import { AudioProcessing } from "~studio/audio-processing/service/AudioProcessing";
import { hasOggOpusHeadersFn } from "~studio/game-config-resource/fn/hasOggOpusHeadersFn";
import { readResourceImportTitleFn } from "~studio/resource-authoring/fn/readResourceImportTitleFn";

const MaxInputBytes = 128 * 1024 * 1024;
const MaxOutputBytes = 32 * 1024 * 1024;
const MaxDurationSeconds = 20 * 60;

const decodeFx = Effect.fn("decodeStudioAudioFileFx")((file: File) =>
	Effect.tryPromise({
		try: async () => {
			if (file.size === 0 || file.size > MaxInputBytes)
				throw new Error("Select nonempty audio files up to 128 MiB each.");
			const input = await file.arrayBuffer();
			const bytes = new Uint8Array(input);
			const context = new OfflineAudioContext(2, 1, 48000);
			// decodeAudioData takes ownership of its input. Keep canonical bytes for a clean pass-through.
			const decoded = await context.decodeAudioData(input.slice(0)).catch((cause) => {
				throw new AudioProcessingError({
					message: `Could not import ${file.name}. This browser could not decode its audio. The codec may be unsupported or the file may be damaged. Try MP3 or WAV.`,
					cause,
				});
			});
			if (decoded.numberOfChannels < 1 || decoded.numberOfChannels > 2)
				throw new Error("Import mono or stereo audio.");
			if (decoded.length === 0 || decoded.duration > MaxDurationSeconds)
				throw new Error("Import audio between one sample and 20 minutes long.");
			if (decoded.sampleRate !== 48000)
				throw new Error("This browser cannot decode audio at 48 kHz.");
			return {
				channels: Array.from(
					{
						length: decoded.numberOfChannels,
					},
					(_, index) => decoded.getChannelData(index),
				),
				original: hasOggOpusHeadersFn(bytes) ? bytes : undefined,
			};
		},
		catch: (cause) =>
			cause instanceof AudioProcessingError
				? cause
				: new AudioProcessingError({
						message: `Could not import ${file.name}. ${cause instanceof Error ? cause.message : "This browser could not decode its audio codec/container. Try MP3 or WAV."}`,
						cause,
					}),
	}),
);

/** Native decoding precedes one sequential worker batch; callers receive upload-ready files only. */
export const prepareStudioAudioFilesFx = Effect.fn("prepareStudioAudioFilesFx")(
	(files: ReadonlyArray<File>) =>
		Effect.forEach(
			files,
			(file) =>
				Effect.gen(function* () {
					const decoded = yield* decodeFx(file);
					const processing = yield* AudioProcessing;
					const bytes = yield* processing.processFx(decoded);
					if (bytes.byteLength > MaxOutputBytes)
						return yield* Effect.fail(
							new AudioProcessingError({
								message:
									"Converted audio must fit within 32 MiB. Use a shorter source.",
							}),
						);
					if (!hasOggOpusHeadersFn(bytes))
						return yield* Effect.fail(
							new AudioProcessingError({
								message: "Audio conversion returned invalid Ogg/Opus.",
							}),
						);
					return yield* Effect.sync(
						() =>
							new File(
								[
									bytes,
								],
								`${readResourceImportTitleFn(file.name)}.ogg`,
								{
									type: "audio/ogg; codecs=opus",
								},
							),
					);
				}),
			{
				concurrency: 1,
			},
		).pipe(withBrowserAudioProcessingFx),
);
