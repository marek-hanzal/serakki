import { Effect } from "effect";
import { expect, it } from "vitest";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import type { PointLight } from "~/lighting/type/PointLight";

it("combines an owner's fading physical sources and retires self light when sources disappear", () => {
	const sources = Effect.runSync(createArtworkLightSourcesFx());
	const light: PointLight = {
		ownerId: "lamp",
		x: 1,
		y: 1,
		radius: 0.01,
		falloff: "soft",
		color: 0xff0000,
		intensity: 0.25,
		saturation: 0,
		itemTint: {
			color: 0x00ff00,
			intensity: 4,
		},
	};
	try {
		const frame = Effect.runSync(
			sources.updateFx([
				light,
				{
					...light,
					color: 0x0000ff,
					intensity: 0.75,
					saturation: 2,
				},
				{
					...light,
					ownerId: "other",
					color: 0xffffff,
					intensity: 1,
				},
			]),
		);
		const own = frame.selfLights.get(frame.owners.get("lamp") ?? -1);
		expect(frame.selfLights.size).toBe(2);
		expect(own?.red).toBeCloseTo(0.25);
		expect(own?.green).toBe(0);
		expect(own?.blue).toBeCloseTo(0.75);
		expect(own?.saturation).toBeCloseTo((0.75 * 0.0722 * 2) / (0.25 * 0.2126 + 0.75 * 0.0722));
		expect(frame.selfLights.get(frame.owners.get("other") ?? -1)?.red).toBe(1);
		const unlit = Effect.runSync(sources.updateFx([]));
		expect(unlit.selfLights.size).toBe(0);
		expect(unlit.owners.size).toBe(0);
	} finally {
		Effect.runSync(sources.closeFx);
	}
});
