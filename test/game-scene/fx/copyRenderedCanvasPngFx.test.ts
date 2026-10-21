// @vitest-environment jsdom
import { Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyRenderedCanvasPngFx } from "~/game-scene/fx/copyRenderedCanvasPngFx";

const originalGetContext = Object.getOwnPropertyDescriptor(
	HTMLCanvasElement.prototype,
	"getContext",
);
afterEach(() => {
	vi.restoreAllMocks();
	if (originalGetContext !== undefined)
		Object.defineProperty(HTMLCanvasElement.prototype, "getContext", originalGetContext);
});

describe("rendered Board pixel copy", () => {
	it("copies the native back buffer synchronously before deferred encoding or a later frame can clear it", async () => {
		const source = document.createElement("canvas");
		source.width = 8000;
		source.height = 4000;
		const copies: HTMLCanvasElement[] = [];
		const drawImage = vi.fn();
		Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
			configurable: true,
			value: function (this: HTMLCanvasElement) {
				copies.push(this);
				return {
					drawImage,
				};
			},
		});
		let encodeFn: BlobCallback | undefined;
		const toBlob = vi
			.spyOn(HTMLCanvasElement.prototype, "toBlob")
			.mockImplementation((callbackFn) => {
				encodeFn = callbackFn;
			});
		const pending = Effect.runFork(
			copyRenderedCanvasPngFx({
				canvas: source,
				width: 4000,
				height: 2000,
			}),
		);
		expect(drawImage).toHaveBeenCalledExactlyOnceWith(
			source,
			0,
			0,
			expect.any(Number),
			expect.any(Number),
		);
		const copy = copies[0];
		if (copy === undefined) throw new Error("No private canvas was created.");
		expect(copy).not.toBe(source);
		expect(toBlob).toHaveBeenCalledWith(expect.any(Function), "image/png");
		expect(pending.pollUnsafe()).toBeUndefined();
		// Browser compositing or scene teardown can now retire the original WebGL buffer.
		source.width = 0;
		if (encodeFn === undefined) throw new Error("Encoding was not requested.");
		encodeFn(
			new Blob(
				[
					"captured",
				],
				{
					type: "image/png",
				},
			),
		);
		expect(await Effect.runPromise(Fiber.join(pending))).toMatch(/^data:image\/png;base64,/);
		expect(drawImage).toHaveBeenCalledOnce();
	});
	it("rejects a native PNG encoding failure instead of publishing a successful empty image", async () => {
		const source = document.createElement("canvas");
		Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
			configurable: true,
			value: () => ({
				drawImage: vi.fn(),
			}),
		});
		vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callbackFn) =>
			callbackFn(null),
		);
		await expect(
			Effect.runPromise(
				copyRenderedCanvasPngFx({
					canvas: source,
					width: 800,
					height: 600,
				}),
			),
		).rejects.toThrow("The Board canvas could not be encoded as PNG.");
	});
});
