import { expect, it } from "vitest";
import { readLightColorFn } from "~/lighting/fn/readLightColorFn";

// Exposure reserves the ambient floor and compresses only summed local light.
it("caps combined light while preserving its hue and the ambient floor", () => {
	const ambient = {
		color: 0xffffff,
		intensity: 0.1,
	};
	const unshadowed = {
		red: 16,
		green: 8,
		blue: 4,
	};
	const lit = readLightColorFn({
		ambient,
		unshadowed,
		maxBrightness: 0.85,
	});
	const red = ((lit >> 16) & 255) / 255;
	const green = ((lit >> 8) & 255) / 255;
	const blue = (lit & 255) / 255;
	expect(red).toBeLessThanOrEqual(Math.round(0.85 * 255) / 255);
	expect((red ** 2.2 - 0.1) / (green ** 2.2 - 0.1)).toBeCloseTo(2, 1);
	expect((green ** 2.2 - 0.1) / (blue ** 2.2 - 0.1)).toBeCloseTo(2, 1);
	expect(
		readLightColorFn({
			ambient: {
				color: 0xffffff,
				intensity: 1,
			},
			unshadowed,
			maxBrightness: 0.85,
		}),
	).toBe(0xd9d9d9);
	expect(
		readLightColorFn({
			ambient,
			unshadowed,
			maxBrightness: 0,
		}),
	).toBe(0);
	const gray = readLightColorFn({
		ambient,
		unshadowed,
		maxBrightness: 0.85,
		saturation: 0,
	});
	expect(gray >> 16).toBe((gray >> 8) & 255);
	expect(gray & 255).toBe((gray >> 8) & 255);
	const vivid = readLightColorFn({
		ambient: {
			color: 0xffffff,
			intensity: 0,
		},
		unshadowed: {
			red: 16,
			green: 0,
			blue: 0,
		},
		maxBrightness: 0.85,
		saturation: 2,
	});
	expect(vivid >> 16).toBeLessThanOrEqual(Math.round(0.85 * 255));
	expect(vivid & 255).toBe(0);
});
