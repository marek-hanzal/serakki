import { expect, it } from "vitest";
import { readAudioTrimFn } from "~studio/audio-processing/fn/readAudioTrimFn";

it("cuts only long edge silence and retains internal pauses and 20 ms at each cut", () => {
	const channel = new Float32Array(24_000);
	channel.fill(0.25, 7_200, 9_600);
	channel.fill(-0.25, 14_400, 16_800);
	expect(
		readAudioTrimFn([
			channel,
		]),
	).toEqual({
		start: 6_240,
		end: 17_760,
	});
});

it("preserves activity in either channel instead of trimming to a single channel", () => {
	const left = new Float32Array(24_000);
	const right = new Float32Array(24_000);
	left.fill(0.1, 4_800, 9_600);
	right.fill(0.1, 14_400, 19_200);
	expect(
		readAudioTrimFn([
			left,
			right,
		]),
	).toEqual({
		start: 3_840,
		end: 20_160,
	});
});

it("retains authored short and completely silent durations", () => {
	const shortEdge = new Float32Array(9_600);
	shortEdge.fill(0.1, 4_799, 4_801);
	expect(
		readAudioTrimFn([
			shortEdge,
		]),
	).toEqual({
		start: 0,
		end: 9_600,
	});
	expect(
		readAudioTrimFn([
			new Float32Array(24_000),
		]),
	).toEqual({
		start: 0,
		end: 24_000,
	});
});
