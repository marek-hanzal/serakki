// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});
const mountFn = () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	return {
		host,
		root,
	};
};

it("updates only the failure observer without restarting the same native image attempt", async () => {
	let reads = 0;
	const source: MediaUrl = {
		key: "same-image",
		useFx: (consumeFx) =>
			Effect.suspend(() => {
				reads += 1;
				return consumeFx("https://cdn.test/same.avif");
			}),
	};
	const oldFailureFn = vi.fn(),
		currentFailureFn = vi.fn();
	const { host, root } = mountFn();
	await act(async () =>
		root.render(
			<MediaImage
				src={source}
				onFailureFn={oldFailureFn}
			/>,
		),
	);
	const image = host.querySelector("img");
	if (image === null) throw new Error("Missing image.");
	const removed = vi.spyOn(image, "removeEventListener");
	await act(async () =>
		root.render(
			<MediaImage
				src={source}
				onFailureFn={currentFailureFn}
			/>,
		),
	);
	expect(reads).toBe(1);
	await act(async () => image.dispatchEvent(new Event("error")));
	expect(oldFailureFn).not.toHaveBeenCalled();
	expect(currentFailureFn).toHaveBeenCalledOnce();
	expect(removed.mock.calls.map(([type]) => type)).toEqual([
		"load",
		"error",
	]);
	await act(async () => image.dispatchEvent(new Event("error")));
	expect(currentFailureFn).toHaveBeenCalledOnce();
});

it("unmount interrupts the exact pending attempt and removes its source and native callbacks", async () => {
	const releasedFn = vi.fn(),
		failedFn = vi.fn();
	const source: MediaUrl = {
		key: "pending-image",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/pending.avif").pipe(
				Effect.onInterrupt(() => Effect.sync(releasedFn)),
			),
	};
	const { host, root } = mountFn();
	await act(async () =>
		root.render(
			<MediaImage
				src={source}
				onFailureFn={failedFn}
			/>,
		),
	);
	const image = host.querySelector("img");
	if (image === null) throw new Error("Missing image.");
	const removed = vi.spyOn(image, "removeEventListener");
	await act(async () => root.unmount());
	roots.splice(roots.indexOf(root), 1);
	expect(releasedFn).toHaveBeenCalledOnce();
	expect(image.getAttribute("src")).toBeNull();
	expect(removed.mock.calls.map(([type]) => type)).toEqual([
		"load",
		"error",
	]);
	await act(async () => {
		image.dispatchEvent(new Event("error"));
		image.dispatchEvent(new Event("load"));
	});
	expect(failedFn).not.toHaveBeenCalled();
	expect(releasedFn).toHaveBeenCalledOnce();
});
