import { Effect } from "effect";
import { RTTNode } from "three/webgpu";
import GaussianBlurNode from "three/addons/tsl/display/GaussianBlurNode.js";
import { vec4 } from "three/tsl";
import { expect, it, vi } from "vitest";
import { createAtmosphereBloomFx } from "~/tile-rendering/fx/createAtmosphereBloomFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import {
	createTestTexture,
	isTestTextureDisposed,
} from "~test/tile-rendering/support/createTestTexture";

it("bounds native glow targets and retires every private allocation after a destructor fails without closing the borrowed field", () => {
	const owner = Effect.runSync(createAtmosphereBloomFx(vec4(1, 1, 1, 1)));
	const nodes: Array<import("three/webgpu").Node> = [];
	owner.node.traverse((node) => nodes.push(node));
	const blurred = nodes.find((node) => node instanceof GaussianBlurNode);
	if (blurred === undefined || !(blurred.textureNode instanceof RTTNode))
		throw new Error("Missing native blur target.");
	const extracted = blurred.textureNode,
		source = createTestTexture();
	const frame = {
		width: 1920,
		height: 1080,
		board: readMainLayoutFn({
			boardWidth: 3,
			boardHeight: 3,
		}),
		field: source,
		fieldSize: 1,
		view: {
			x: 960,
			y: 540,
			scale: 1,
		},
		enabled: true,
	};
	Effect.runSync(owner.updateFx(frame));
	expect(owner.isEnabledFn()).toBe(true);
	expect(extracted.width).toBe(512);
	expect(extracted.height).toBe(288);
	const disposed = vi.spyOn(extracted, "dispose"),
		disposeBlurFn = blurred.dispose.bind(blurred);
	vi.spyOn(blurred, "dispose").mockImplementation(() => {
		disposeBlurFn();
		throw new Error("Native blur retirement failed");
	});
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Native blur retirement failed");
	expect(() => Effect.runSync(owner.closeFx)).toThrow("Native blur retirement failed");
	expect(disposed).toHaveBeenCalledOnce();
	expect(isTestTextureDisposed(source)).toBe(false);
	Effect.runSync(owner.updateFx(frame));
	expect(owner.isEnabledFn()).toBe(false);
	source.dispose();
});
