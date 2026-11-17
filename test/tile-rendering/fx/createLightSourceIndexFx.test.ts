import { Effect } from "effect";
import { DataTexture } from "three/webgpu";
import { expect, it, vi } from "vitest";
import type { PointLight } from "~/lighting/type/PointLight";
import { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import type { LightSourceIndex } from "~/tile-rendering/type/LightSourceIndex";

const readMembersFn = (frame: LightSourceIndex, x: number, y: number) => {
	const { bounds, layout, texture } = frame;
	const cx = Math.floor((x - bounds.x) / bounds.z),
		cy = Math.floor((y - bounds.y) / bounds.z);
	// biome-ignore lint/plugin/review-long-condition: Disabled or out-of-grid samples have no packed membership to decode.
	if (layout.w === 0 || cx < 0 || cy < 0 || cx >= bounds.w || cy >= layout.x) return null;
	if (!(texture instanceof DataTexture) || !(texture.image.data instanceof Uint8Array))
		throw new Error("Expected packed source membership.");
	const data = texture.image.data;
	const indices: number[] = [];
	for (let word = 0; word < layout.y; word++) {
		const offset = ((cy * bounds.w + cx) * layout.y + word) * 4;
		const mask =
			(data[offset] |
				(data[offset + 1] << 8) |
				(data[offset + 2] << 16) |
				(data[offset + 3] << 24)) >>>
			0;
		for (let bit = 0; bit < 32; bit++)
			if ((mask & (1 << bit)) !== 0) indices.push(word * 32 + bit);
	}
	return indices;
};

it("keeps every ordered source through replacement, bounds changes, fallback and retirement", () => {
	const owner = Effect.runSync(createLightSourceIndexFx());
	const texture = owner.frame.texture;
	const retired = vi.fn();
	texture.addEventListener("dispose", retired);
	const bounds = {
		x: 0,
		y: 0,
		width: 32,
		height: 8,
	};
	const selected = [
		31,
		32,
		63,
		64,
	];
	const sources: PointLight[] = Array.from(
		{
			length: 65,
		},
		(_, index) => ({
			ownerId: `owner:${index % 2}`,
			x: selected.includes(index) ? 1 : 20 + (index % 10),
			y: 1,
			falloff: "physical" as const,
			radius: 0.5,
			color: 0xffffff,
			intensity: 1,
			saturation: 1,
		}),
	);
	try {
		Effect.runSync(owner.updateFx(sources, bounds));
		expect(readMembersFn(owner.frame, 1, 1)).toEqual(selected);
		expect(readMembersFn(owner.frame, -1, 1)).toBeNull();
		const firstVersion = texture.version;
		Effect.runSync(
			owner.updateFx(
				sources.map((source) => ({
					...source,
					color: 0xff0000,
					intensity: 2,
				})),
				bounds,
			),
		);
		expect(texture.version).toBe(firstVersion);
		Effect.runSync(
			owner.updateFx(
				[
					...sources,
				].reverse(),
				bounds,
			),
		);
		expect(readMembersFn(owner.frame, 1, 1)).toEqual([
			0,
			1,
			32,
			33,
		]);
		Effect.runSync(
			owner.updateFx(
				sources.map((source) => ({
					...source,
					x: source.x + 2,
					y: source.y + 2,
				})),
				bounds,
			),
		);
		expect(readMembersFn(owner.frame, 1, 1)).toEqual([]);
		expect(readMembersFn(owner.frame, 3, 3)).toEqual(selected);
		Effect.runSync(
			owner.updateFx(sources, {
				...bounds,
				width: 128,
				height: 128,
			}),
		);
		expect(readMembersFn(owner.frame, 1, 1)).toEqual(selected);
		expect(retired).toHaveBeenCalledTimes(2);
		const largeVersion = texture.version;
		Effect.runSync(
			owner.updateFx(
				sources.map((source) => ({
					...source,
					falloff: "physical" as const,
					radius: 1024,
				})),
				bounds,
			),
		);
		expect(readMembersFn(owner.frame, 1, 1)).toBeNull();
		Effect.runSync(owner.updateFx(sources.slice(0, 7), bounds));
		expect(readMembersFn(owner.frame, 1, 1)).toBeNull();
		Effect.runSync(
			owner.updateFx(sources, {
				...bounds,
				width: 256,
				height: 256,
			}),
		);
		expect(readMembersFn(owner.frame, 1, 1)).toBeNull();
		expect(texture.version).toBe(largeVersion);
		Effect.runSync(owner.updateFx(sources, bounds));
		expect(readMembersFn(owner.frame, 1, 1)).toEqual(selected);
		expect(retired).toHaveBeenCalledTimes(3);
	} finally {
		Effect.runSync(owner.closeFx);
	}
	const closedVersion = texture.version;
	Effect.runSync(owner.closeFx);
	Effect.runSync(owner.updateFx(sources, bounds));
	expect(readMembersFn(owner.frame, 1, 1)).toBeNull();
	expect(texture.version).toBe(closedVersion);
	expect(retired).toHaveBeenCalledTimes(4);
});
