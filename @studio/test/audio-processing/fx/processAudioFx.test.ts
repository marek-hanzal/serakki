import { Effect } from "effect";
import { expect, it } from "vitest";
import { processAudioFx } from "~studio/audio-processing/fx/processAudioFx";

const readFrameExtentFn = (bytes: Uint8Array<ArrayBuffer>) => {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const preSkip = view.getUint16(28 + 10, true);
	let offset = 0;
	let finalGranule = 0;
	while (offset < bytes.length) {
		const segments = bytes[offset + 26];
		let size = 27 + segments;
		for (let index = 0; index < segments; index++) size += bytes[offset + 27 + index];
		if ((bytes[offset + 5] & 4) !== 0)
			finalGranule = Number(view.getBigUint64(offset + 6, true));
		offset += size;
	}
	return finalGranule - preSkip;
};

it("encodes exactly the retained duration and reuses canonical bytes when no cut is needed", async () => {
	const channel = new Float32Array(24_000);
	for (let frame = 7_200; frame < 16_800; frame++)
		channel[frame] = Math.sin((frame * 440 * 2 * Math.PI) / 48_000) * 0.5;
	const bytes = await Effect.runPromise(
		processAudioFx({
			channels: [
				channel,
			],
		}),
	);
	expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("OggS");
	expect(new TextDecoder().decode(bytes.subarray(28, 36))).toBe("OpusHead");
	expect(bytes[28 + 9]).toBe(1);
	// The initial zero crossing is silent too; both retained edges are included in the final granule.
	expect(readFrameExtentFn(bytes)).toBe(11_519);
	const retained = channel.slice(6_241, 17_760);
	const preserved = await Effect.runPromise(
		processAudioFx({
			channels: [
				retained,
			],
			original: bytes,
		}),
	);
	expect(preserved).toBe(bytes);
});

it("rejects invalid PCM at the worker boundary before canonical passthrough or WASM", async () => {
	for (const channels of [
		[
			new Float32Array(4),
			new Float32Array(3),
		],
		[
			new Float32Array([
				0,
				Number.NaN,
			]),
		],
	])
		await expect(
			Effect.runPromise(
				processAudioFx({
					channels,
					original: new Uint8Array([
						1,
					]),
				}),
			),
		).rejects.toBeInstanceOf(Error);
});
