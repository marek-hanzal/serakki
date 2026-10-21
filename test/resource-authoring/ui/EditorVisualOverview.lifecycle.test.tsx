// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { EditorVisualOverview } from "~/resource-authoring/ui/EditorVisualOverview";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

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
	return {
		host,
		renderFn,
		imageFn,
	};
};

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
});
