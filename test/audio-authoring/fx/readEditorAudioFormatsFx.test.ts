import { Cause, Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { readEditorAudioFormatsFx } from "~/audio-authoring/fx/readEditorAudioFormatsFx";

afterEach(() => vi.unstubAllGlobals());

it("omits a rejected codec while continuing native probes sequentially in one context", async () => {
	let requests = 0;
	let active = 0;
	let maximumActive = 0;
	let contexts = 0;
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(Uint8Array.of(++requests))),
	);
	vi.stubGlobal(
		"OfflineAudioContext",
		class {
			constructor() {
				contexts++;
			}
			async decodeAudioData(bytes: ArrayBuffer) {
				maximumActive = Math.max(maximumActive, ++active);
				await Promise.resolve();
				active--;
				if (new Uint8Array(bytes)[0] === 6) throw new Error("ALAC is unsupported here.");
				return {
					length: 4800,
					numberOfChannels: 2,
				};
			}
		},
	);
	expect(await Effect.runPromise(readEditorAudioFormatsFx)).toEqual([
		"MP3",
		"WAV (PCM 16-bit)",
		"FLAC",
		"M4A (AAC-LC)",
		"M4A (Opus)",
		"Ogg (Opus)",
		"Ogg (Vorbis)",
	]);
	expect({
		requests,
		contexts,
		maximumActive,
	}).toEqual({
		requests: 8,
		contexts: 1,
		maximumActive: 1,
	});
});

it("does not report unavailable sample assets as unsupported codecs", async () => {
	const decodeFn = vi.fn();
	vi.stubGlobal(
		"fetch",
		vi.fn(
			async () =>
				new Response(null, {
					status: 503,
				}),
		),
	);
	vi.stubGlobal(
		"OfflineAudioContext",
		class {
			decodeAudioData = decodeFn;
		},
	);
	const result = await Effect.runPromiseExit(readEditorAudioFormatsFx);
	expect(Exit.isFailure(result)).toBe(true);
	if (Exit.isSuccess(result))
		throw new Error("Expected unavailable probe assets to fail the check.");
	expect(Cause.squash(result.cause)).toMatchObject({
		message: "Audio format samples could not be loaded.",
	});
	expect(decodeFn).not.toHaveBeenCalled();
});
