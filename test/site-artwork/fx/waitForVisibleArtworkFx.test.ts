// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { waitForVisibleArtworkFx } from "~/site-artwork/fx/waitForVisibleArtworkFx";
import { decodeArtworkFx } from "~/site-artwork/fx/decodeArtworkFx";
import { watchArtworkDecodeFx } from "~/site-artwork/fx/watchArtworkDecodeFx";

it("delivers the reveal before acknowledging the transition's shared decode", async () => {
	const image = document.createElement("img");
	image.dataset.ui = "ArtworkImage";
	image.getBoundingClientRect = () => new DOMRect(10, 10, 100, 100);
	let finishDecodeFn: (() => void) | undefined;
	image.decode = vi.fn(
		() =>
			new Promise<void>((resolve) => {
				finishDecodeFn = resolve;
			}),
	);
	document.body.append(image);
	let ready = false;
	try {
		const transition = Effect.runPromise(waitForVisibleArtworkFx()).then(() => {
			expect(ready).toBe(true);
		});
		const stopWatchingFn = Effect.runSync(
			watchArtworkDecodeFx(image, () => {
				ready = true;
			}),
		);
		expect(image.decode).toHaveBeenCalledOnce();
		finishDecodeFn?.();
		await transition;
		stopWatchingFn();
	} finally {
		image.remove();
	}
});

it("waits only for visible artwork, starts its lazy request and tolerates a failed decorative image", async () => {
	const visible = document.createElement("img");
	const offscreen = document.createElement("img");
	for (const image of [
		visible,
		offscreen,
	]) {
		image.dataset.ui = "ArtworkImage";
		image.loading = "lazy";
		document.body.append(image);
	}
	visible.getBoundingClientRect = () => new DOMRect(10, 10, 100, 100);
	offscreen.getBoundingClientRect = () => new DOMRect(10, 2000, 100, 100);
	let failDecodeFn: ((cause: Error) => void) | undefined;
	visible.decode = vi.fn(
		() =>
			new Promise<void>((_resolve, reject) => {
				failDecodeFn = reject;
			}),
	);
	offscreen.decode = vi.fn();
	let settled = false;
	try {
		const pending = Effect.runPromise(waitForVisibleArtworkFx()).then(() => {
			settled = true;
		});
		const reveal = Effect.runPromise(decodeArtworkFx(visible)).catch(() => {});
		expect(visible.loading).toBe("eager");
		expect(visible.decode).toHaveBeenCalledOnce();
		expect(offscreen.loading).toBe("lazy");
		expect(offscreen.decode).not.toHaveBeenCalled();
		await Promise.resolve();
		expect(settled).toBe(false);
		failDecodeFn?.(new Error("Invalid image."));
		await pending;
		await reveal;
		expect(settled).toBe(true);
	} finally {
		visible.remove();
		offscreen.remove();
	}
});
