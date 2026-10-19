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
	const onReadyFn = vi.fn(() => imageRef.current?.getAttribute("src"));
	const queueRenderFn = (src: string) =>
		root.render(
			<ArtworkImage
				ref={imageRef}
				onReadyFn={onReadyFn}
				src={src}
				alt=""
				width="640"
				height="640"
			/>,
		);
	const renderFn = async (src: string) => {
		await act(async () => queueRenderFn(src));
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
		await act(async () => {
			decoded.shift()?.();
			await Promise.resolve();
			queueRenderFn("/second.avif");
		});
		const replacement = imageRef.current;
		if (replacement === null) throw new Error("Missing replacement artwork.");
		image = replacement;
		expect(image.dataset.uiReady).toBe("false");
		expect(onReadyFn.mock.results.map((result) => result.value)).toEqual([
			"/second.avif",
		]);
		expect(onReadyFn).toHaveBeenCalledOnce();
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

it("keeps one decode through observer changes and notifies the current owner after reveal commits", async () => {
	const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
	const decoded = Promise.withResolvers<void>();
	const decodeFn = vi.fn(() => decoded.promise);
	Object.defineProperty(HTMLImageElement.prototype, "decode", {
		configurable: true,
		value: decodeFn,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const firstRef = createRef<HTMLImageElement>();
	const firstReadyFn = vi.fn();
	const releaseRefFn = vi.fn();
	const attachRefFn = vi.fn(() => releaseRefFn);
	const currentReadyFn = vi.fn(() => {
		const image = container.querySelector("img");
		expect(image?.dataset.uiReady).toBe("true");
	});
	let mounted = true;
	try {
		await act(async () =>
			root.render(
				<ArtworkImage
					src="/one.avif"
					alt=""
					ref={firstRef}
					onReadyFn={firstReadyFn}
				/>,
			),
		);
		const image = firstRef.current;
		if (image === null) throw new Error("Missing artwork.");
		await act(async () => image.dispatchEvent(new Event("load")));
		await act(async () =>
			root.render(
				<ArtworkImage
					src="/one.avif"
					alt=""
					ref={attachRefFn}
					onReadyFn={currentReadyFn}
				/>,
			),
		);
		expect(container.querySelector("img")).toBe(image);
		expect(firstRef.current).toBeNull();
		expect(attachRefFn).toHaveBeenCalledExactlyOnceWith(image);
		expect(decodeFn).toHaveBeenCalledOnce();
		await act(async () => decoded.resolve());
		expect(firstReadyFn).not.toHaveBeenCalled();
		expect(currentReadyFn).toHaveBeenCalledOnce();
		await act(async () => root.unmount());
		mounted = false;
		expect(releaseRefFn).toHaveBeenCalledOnce();
	} finally {
		decoded.resolve();
		if (mounted) await act(async () => root.unmount());
		container.remove();
		if (original) Object.defineProperty(HTMLImageElement.prototype, "decode", original);
		else Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
	}
});
