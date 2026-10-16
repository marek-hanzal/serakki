// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("reveals only a fully decoded current source, retiring pending decoding after replacement or unmount", async () => {
	const decoded: Array<() => void> = [];
	const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
	Object.defineProperty(HTMLImageElement.prototype, "decode", {
		configurable: true,
		value: vi.fn(() => new Promise<void>((resolve) => decoded.push(resolve))),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const imageRef = createRef<HTMLImageElement>();
	const onReadyFn = vi.fn();
	const renderFn = async (src: string) => {
		await act(async () =>
			root.render(
				<ArtworkImage
					ref={imageRef}
					onReadyFn={onReadyFn}
					src={src}
					alt=""
					width="640"
					height="640"
				/>,
			),
		);
		const image = imageRef.current;
		if (!image) throw new Error("Missing artwork image.");
		return image;
	};
	let mounted = true;
	try {
		let image = await renderFn("/first.avif");
		expect(image.dataset.uiReady).toBe("false");
		await act(async () => image.dispatchEvent(new Event("load")));
		expect(image.dataset.uiReady).toBe("false");
		expect(onReadyFn).not.toHaveBeenCalled();
		image = await renderFn("/second.avif");
		await act(async () => decoded.shift()?.());
		expect(image.dataset.uiReady).toBe("false");
		await act(async () => image.dispatchEvent(new Event("load")));
		await act(async () => decoded.shift()?.());
		expect(image.dataset.uiReady).toBe("true");
		expect(onReadyFn).toHaveBeenCalledOnce();
		image = await renderFn("/third.avif");
		expect(image.dataset.uiReady).toBe("false");
		await act(async () => image.dispatchEvent(new Event("load")));
		image = await renderFn("/second.avif");
		await act(async () => decoded.shift()?.());
		expect(image.dataset.uiReady).toBe("false");
		await act(async () => image.dispatchEvent(new Event("load")));
		await act(async () => {
			decoded.shift()?.();
			await Promise.resolve();
			root.unmount();
		});
		mounted = false;
		expect(imageRef.current).toBeNull();
		expect(container.childElementCount).toBe(0);
		expect(onReadyFn).toHaveBeenCalledOnce();
	} finally {
		if (mounted) await act(async () => root.unmount());
		container.remove();
		if (original) Object.defineProperty(HTMLImageElement.prototype, "decode", original);
		else Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
	}
});
