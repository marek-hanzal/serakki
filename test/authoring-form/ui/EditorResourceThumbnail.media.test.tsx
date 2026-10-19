// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { EditorResourceThumbnail } from "~/authoring-form/ui/EditorResourceThumbnail";

const source = vi.hoisted<{
	url?: MediaUrl;
}>(() => ({}));
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: () => source.url,
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		resources: [
			{
				uid: "hero",
				type: "image",
				title: "Hero",
				size: 1,
				version: "v1",
			},
		],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

it("keeps a failed media identity hidden until resource replacement and admits the new renewable image", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const readFn = vi.fn();
	const failed: MediaUrl = {
		key: "account/project/hero/v1",
		useFx: () =>
			Effect.sync(readFn).pipe(Effect.andThen(Effect.fail(new Error("Image unavailable")))),
	};
	const current: MediaUrl = {
		key: "account/project/hero/v2",
		useFx: (consumeFx) =>
			Effect.sync(readFn).pipe(Effect.andThen(consumeFx("https://cdn.test/hero-v2.avif"))),
	};
	const renderFn = async (url: MediaUrl) => {
		source.url = url;
		await act(async () => root.render(<EditorResourceThumbnail resourceUid="hero" />));
	};
	try {
		await renderFn(failed);
		expect(host.querySelector("img")).toBeNull();
		expect(readFn).toHaveBeenCalledOnce();
		await renderFn({
			...failed,
		});
		expect(host.querySelector("img")).toBeNull();
		expect(readFn).toHaveBeenCalledOnce();
		await renderFn(current);
		expect(host.querySelector("img")?.getAttribute("src")).toBe(
			"https://cdn.test/hero-v2.avif",
		);
		expect(readFn).toHaveBeenCalledTimes(2);
		await act(async () => host.querySelector("img")?.dispatchEvent(new Event("load")));
		await renderFn("/api/media/editor/native-resource");
		expect(host.querySelector("img")?.getAttribute("src")).toBe(
			"/api/media/editor/native-resource",
		);
		expect(readFn).toHaveBeenCalledTimes(2);
	} finally {
		await act(async () => root.unmount());
		host.remove();
		source.url = undefined;
	}
});
