// @vitest-environment jsdom
import { Effect } from "effect";
import {
	BufferImageSource,
	Container,
	RenderTexture,
	Texture,
	TexturePool,
	type Filter,
	type FilterSystem,
} from "pixi.js";
import { expect, it, vi } from "vitest";
import { createAtmosphereBloomFx } from "~/tile-rendering/fx/createAtmosphereBloomFx";

it("returns borrowed GPU targets after a failed glow pass and can recover without retaining the scene", () => {
	const container = new Container();
	const source = new BufferImageSource({
		resource: new Uint16Array(8),
		width: 2,
		height: 1,
		format: "rgba16float",
	});
	const owner = Effect.runSync(
		createAtmosphereBloomFx({
			container,
			atmosphereSource: source,
		}),
	);
	const bloom = container.filters?.[0];
	if (bloom === undefined) throw new Error("Missing bloom filter");
	const frame = {
		width: 1920,
		height: 1080,
		board: {
			x: 0,
			y: 0,
			width: 1536,
			height: 1536,
		},
		enabled: true,
	};
	const input = RenderTexture.create({
		width: frame.width,
		height: frame.height,
	});
	const acquired = vi.spyOn(TexturePool, "getOptimalTexture");
	const returned = vi.spyOn(TexturePool, "returnTexture");
	const applyFilter = vi.fn((_filter: Filter) => {});
	// Only the filter submission boundary is injected; Pixi filters, uniforms and texture leases are real.
	const manager = {
		applyFilter,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The GPU device is outside this failure/lease proof.
	} as unknown as FilterSystem;
	try {
		Effect.runSync(owner.updateFx(frame));
		applyFilter.mockImplementationOnce(() => {
			throw new Error("GPU submission failed");
		});
		expect(() => bloom.apply(manager, input, input, true)).toThrow("GPU submission failed");
		const targets = acquired.mock.results.map((result) => result.value);
		expect(targets).toHaveLength(2);
		expect(returned.mock.calls.flat()).toEqual(expect.arrayContaining(targets));
		for (const target of targets) {
			expect(target.source.format).toBe("rgba16float");
			expect(
				Math.max(target.source.pixelWidth, target.source.pixelHeight),
			).toBeLessThanOrEqual(512);
		}
		expect(bloom.resources.uGlow).toBe(Texture.EMPTY.source);
		bloom.apply(manager, input, input, true);
		expect(returned).toHaveBeenCalledTimes(acquired.mock.calls.length);
		expect(new Set(acquired.mock.results.map((result) => result.value)).size).toBe(2);
		Effect.runSync(owner.closeFx);
		Effect.runSync(owner.closeFx);
		Effect.runSync(owner.updateFx(frame));
		expect(container.filters).toBeNull();
		expect(source.destroyed).toBe(false);
	} finally {
		Effect.runSync(owner.closeFx);
		acquired.mockRestore();
		returned.mockRestore();
		input.destroy(true);
		source.destroy();
		container.destroy();
	}
});
