import { Effect } from "effect";

import aac from "~/audio-authoring/assets/aac-lc.m4a?url";
import alac from "~/audio-authoring/assets/alac.m4a?url";
import flac from "~/audio-authoring/assets/flac.flac?url";
import mp3 from "~/audio-authoring/assets/mp3.mp3?url";
import mp4Opus from "~/audio-authoring/assets/opus.m4a?url";
import oggOpus from "~/audio-authoring/assets/opus.ogg?url";
import wav from "~/audio-authoring/assets/pcm.wav?url";
import vorbis from "~/audio-authoring/assets/vorbis.ogg?url";

const probes = [
	{
		label: "MP3",
		url: mp3,
	},
	{
		label: "WAV (PCM 16-bit)",
		url: wav,
	},
	{
		label: "FLAC",
		url: flac,
	},
	{
		label: "M4A (AAC-LC)",
		url: aac,
	},
	{
		label: "M4A (Opus)",
		url: mp4Opus,
	},
	{
		label: "M4A (ALAC)",
		url: alac,
	},
	{
		label: "Ogg (Opus)",
		url: oggOpus,
	},
	{
		label: "Ogg (Vorbis)",
		url: vorbis,
	},
] as const;

/** Real silent decodes verify codec/container pairs; no playback or encoder worker is acquired. */
export const readEditorAudioFormatsFx = Effect.gen(function* () {
	const context = yield* Effect.try({
		try: () => new OfflineAudioContext(2, 1, 48_000),
		catch: (cause) =>
			new Error("Native audio format detection is unavailable.", {
				cause,
			}),
	});
	const supported = yield* Effect.forEach(
		probes,
		({ label, url }) =>
			Effect.gen(function* () {
				// A missing asset says nothing about codec support and fails the whole check.
				const bytes = yield* Effect.tryPromise({
					try: async (signal) => {
						const response = await fetch(url, {
							signal,
						});
						if (!response.ok)
							throw new Error(`Audio probe request failed: ${response.status}.`);
						return response.arrayBuffer();
					},
					catch: (cause) =>
						new Error("Audio format samples could not be loaded.", {
							cause,
						}),
				}).pipe(Effect.timeout("10 seconds"));
				return yield* Effect.tryPromise({
					try: () => context.decodeAudioData(bytes),
					catch: (cause) => cause,
				}).pipe(
					Effect.map((audio) =>
						audio.length > 0 && audio.numberOfChannels === 2 ? label : undefined,
					),
					Effect.catch(() => Effect.succeed(undefined)),
					Effect.timeout("5 seconds"),
				);
			}),
		{
			concurrency: 1,
		},
	);
	return supported.filter((label) => label !== undefined);
});
