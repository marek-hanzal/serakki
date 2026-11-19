import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { prepareStudioAudioFilesFx } from "~studio/audio-authoring/fx/prepareStudioAudioFilesFx";
import { AudioProcessingError } from "~studio/audio-processing/error/AudioProcessingError";
import { AudioProcessing } from "~studio/audio-processing/service/AudioProcessing";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";

// The real worker has separate transport/codec proofs; this suite owns native decoding admission.
vi.mock("~studio/audio-processing/fx/withBrowserAudioProcessingFx", () => ({
	withBrowserAudioProcessingFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
}));

afterEach(() => vi.unstubAllGlobals());

it("passes decoded 48 kHz audio to processing and returns canonical upload bytes", async () => {
	const canonical = Uint8Array.from(createTestOggOpusBytesFn());
	const input = new File(
		[
			Uint8Array.from(canonical),
		],
		"Source.ogg",
	);
	const pcm = new Float32Array([
		0.2,
		-0.2,
	]);
	vi.stubGlobal(
		"OfflineAudioContext",
		class {
			constructor(channels: number, length: number, rate: number) {
				expect([
					channels,
					length,
					rate,
				]).toEqual([
					2,
					1,
					48000,
				]);
			}
			async decodeAudioData() {
				return {
					numberOfChannels: 1,
					sampleRate: 48000,
					length: 2,
					duration: 2 / 48000,
					getChannelData: () => pcm,
				};
			}
		},
	);
	const processFx = vi.fn((request: AudioProcessing.Request) =>
		Effect.sync(() => {
			expect(request.channels).toEqual([
				pcm,
			]);
			expect(request.original).toEqual(canonical);
			return Uint8Array.from(canonical);
		}),
	);
	const files = await Effect.runPromise(
		prepareStudioAudioFilesFx([
			input,
		]).pipe(
			Effect.provideService(AudioProcessing, {
				processFx,
			}),
		),
	);
	expect(
		files.map(({ name, type }) => [
			name,
			type,
		]),
	).toEqual([
		[
			"Source.ogg",
			"audio/ogg; codecs=opus",
		],
	]);
	expect(new Uint8Array(await files[0]!.arrayBuffer())).toEqual(canonical);
	expect(new Uint8Array(await input.arrayBuffer())).toEqual(canonical);
});

it("retains a native decoder rejection for the selected file without starting encoding", async () => {
	const cause = new DOMException("Unable to decode audio data", "EncodingError");
	const processFx = vi.fn(() => Effect.succeed(Uint8Array.from(createTestOggOpusBytesFn())));
	vi.stubGlobal(
		"OfflineAudioContext",
		class {
			async decodeAudioData() {
				throw cause;
			}
		},
	);
	const error = await Effect.runPromise(
		prepareStudioAudioFilesFx([
			new File(
				[
					"input",
				],
				"Unsupported.m4a",
			),
		]).pipe(
			Effect.provideService(AudioProcessing, {
				processFx,
			}),
			Effect.flip,
		),
	);
	expect(error).toBeInstanceOf(AudioProcessingError);
	expect(error.cause).toBe(cause);
	expect(error.message).toContain("Unsupported.m4a");
	expect(processFx).not.toHaveBeenCalled();
});

it("fails a multichannel input without handing it to the encoder", async () => {
	const processFx = vi.fn(() => Effect.succeed(Uint8Array.from(createTestOggOpusBytesFn())));
	vi.stubGlobal(
		"OfflineAudioContext",
		class {
			async decodeAudioData() {
				return {
					numberOfChannels: 6,
					sampleRate: 48000,
					length: 48000,
					duration: 1,
				};
			}
		},
	);
	await expect(
		Effect.runPromise(
			prepareStudioAudioFilesFx([
				new File(
					[
						"input",
					],
					"Surround.m4a",
				),
			]).pipe(
				Effect.provideService(AudioProcessing, {
					processFx,
				}),
			),
		),
	).rejects.toMatchObject({
		message: expect.stringContaining("mono or stereo"),
	});
	expect(processFx).not.toHaveBeenCalled();
});

it("rejects empty files before asking the native decoder to allocate", async () => {
	const contextFn = vi.fn();
	vi.stubGlobal("OfflineAudioContext", contextFn);
	await expect(
		Effect.runPromise(
			prepareStudioAudioFilesFx([
				new File([], "Empty.mp3"),
			]).pipe(
				Effect.provideService(AudioProcessing, {
					processFx: () => Effect.die("Unexpected encoding"),
				}),
			),
		),
	).rejects.toMatchObject({
		message: expect.stringContaining("nonempty audio"),
	});
	expect(contextFn).not.toHaveBeenCalled();
});
