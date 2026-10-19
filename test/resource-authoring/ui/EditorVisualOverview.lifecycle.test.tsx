// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act, type ComponentProps } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { EditorVisualOverview } from "~/resource-authoring/ui/EditorVisualOverview";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const delivery = vi.hoisted(
	(): {
		beforeLoadFn: (() => void) | undefined;
	} => ({
		beforeLoadFn: undefined,
	}),
);
vi.mock("~/resource-delivery/ui/MediaImage", async (original) => {
	const actual = await original<typeof import("~/resource-delivery/ui/MediaImage")>();
	return {
		// Retain the real native source owner; publish a replacement just before its saved observer runs.
		MediaImage: (props: ComponentProps<typeof actual.MediaImage>) => (
			<actual.MediaImage
				{...props}
				onLoad={(event) => {
					const beforeLoadFn = delivery.beforeLoadFn;
					delivery.beforeLoadFn = undefined;
					beforeLoadFn?.();
					props.onLoad?.(event);
				}}
			/>
		),
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	delivery.beforeLoadFn = undefined;
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const resource: ProjectResourceSchema.Type = {
	uid: "first",
	type: "image",
	title: "First image",
	size: 30,
	version: "1",
};
const mountFn = () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	const renderFn = (current: ProjectResourceSchema.Type, url?: MediaUrl) =>
		root.render(
			<TranslationTestProvider>
				<EditorVisualOverview
					dataUi="VisualOverview"
					detailsDataUi="VisualFacts"
					previewDataUi="VisualPreview"
					resource={current}
					url={url}
				/>
			</TranslationTestProvider>,
		);
	const imageFn = () => {
		const image = host.querySelector("img");
		if (image === null) throw new Error("Missing preview image.");
		return image;
	};
	const loadFn = (width: number, height: number) => {
		const image = imageFn();
		Object.defineProperties(image, {
			naturalWidth: {
				value: width,
				configurable: true,
			},
			naturalHeight: {
				value: height,
				configurable: true,
			},
		});
		image.dispatchEvent(new Event("load"));
	};
	return {
		host,
		renderFn,
		imageFn,
		loadFn,
	};
};

it("rejects a retired load observer after its successor image already published dimensions", async () => {
	const f = mountFn();
	await act(async () => f.renderFn(resource, "/first.avif"));
	delivery.beforeLoadFn = () => {
		flushSync(() =>
			f.renderFn(
				{
					...resource,
					uid: "second",
				},
				"/second.avif",
			),
		);
		f.loadFn(800, 400);
	};
	await act(async () => f.loadFn(200, 100));
	expect(f.host.textContent).toContain("800 × 400 px");
});

it("retains a measured native image through metadata publication but replaces it with the resource or version", async () => {
	const f = mountFn();
	await act(async () => f.renderFn(resource, "/shared.avif"));
	await act(async () => f.loadFn(200, 100));
	const originalImage = f.imageFn();
	await act(async () =>
		f.renderFn(
			{
				...resource,
				title: "Renamed",
			},
			"/shared.avif",
		),
	);
	expect(f.imageFn()).toBe(originalImage);
	expect(f.host.textContent).toContain("200 × 100 px");
	const second = {
		...resource,
		uid: "second",
	};
	await act(async () => f.renderFn(second, "/shared.avif"));
	expect(f.imageFn()).not.toBe(originalImage);
	expect(f.host.textContent).not.toContain("200 × 100 px");
	await act(async () => f.loadFn(300, 150));
	const secondImage = f.imageFn();
	await act(async () =>
		f.renderFn(
			{
				...second,
				version: "2",
			},
			"/shared.avif",
		),
	);
	expect(f.imageFn()).not.toBe(secondImage);
	expect(f.host.textContent).not.toContain("300 × 150 px");
	await act(async () => f.loadFn(640, 320));
	expect(f.host.textContent).toContain("640 × 320 px");
});

it("retires decoded dimensions while its URL is absent instead of reviving them when that URL returns", async () => {
	const f = mountFn();
	await act(async () => f.renderFn(resource, "/first.avif"));
	await act(async () => f.loadFn(200, 100));
	await act(async () => f.renderFn(resource));
	expect(f.host.querySelector("img")).toBeNull();
	await act(async () => f.renderFn(resource, "/first.avif"));
	expect(f.host.textContent).not.toContain("200 × 100 px");
	await act(async () => f.loadFn(640, 320));
	expect(f.host.textContent).toContain("640 × 320 px");
});

it("releases a pending renewable load on resource replacement while metadata keeps that same load", async () => {
	const f = mountFn();
	const requestedFn = vi.fn();
	const interruptedFn = vi.fn();
	const source: MediaUrl = {
		key: "shared-image",
		useFx: (consumeFx) =>
			Effect.sync(requestedFn).pipe(
				Effect.andThen(consumeFx("https://cdn.test/shared.avif")),
				Effect.onInterrupt(() => Effect.sync(interruptedFn)),
			),
	};
	await act(async () => f.renderFn(resource, source));
	const image = f.imageFn();
	await act(async () =>
		f.renderFn(
			{
				...resource,
				title: "Renamed",
			},
			source,
		),
	);
	expect(f.imageFn()).toBe(image);
	expect(requestedFn).toHaveBeenCalledOnce();
	expect(interruptedFn).not.toHaveBeenCalled();
	await act(async () =>
		f.renderFn(
			{
				...resource,
				version: "2",
			},
			source,
		),
	);
	expect(f.imageFn()).not.toBe(image);
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(requestedFn).toHaveBeenCalledTimes(2);
	await act(async () => f.loadFn(640, 320));
	expect(f.host.textContent).toContain("640 × 320 px");
});
