// @vitest-environment jsdom
import { Deferred, Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorVisualDropZone } from "~/resource-authoring/ui/EditorVisualDropZone";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (label: string) => label,
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

it("retires a pending CDN preview when an owned draft blob replaces it and releases only the draft URL", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const ready = Deferred.makeUnsafe<void>();
	const stoppedFn = vi.fn();
	const requestedFn = vi.fn();
	const source: MediaUrl = {
		key: "account/project/hero/v1",
		useFx: (consumeFx) =>
			Effect.acquireUseRelease(
				Effect.sync(requestedFn),
				() =>
					Deferred.await(ready).pipe(
						Effect.andThen(consumeFx("https://cdn.test/hero.avif")),
					),
				() => Effect.sync(stoppedFn),
			),
	};
	const createDescriptor = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
	const revokeDescriptor = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
	const createFn = vi.fn(() => "blob:test:replacement");
	const revokeFn = vi.fn();
	Object.defineProperty(URL, "createObjectURL", {
		configurable: true,
		value: createFn,
	});
	Object.defineProperty(URL, "revokeObjectURL", {
		configurable: true,
		value: revokeFn,
	});
	const renderFn = async (currentUrl: MediaUrl, file?: File) =>
		act(async () =>
			root.render(
				<EditorVisualDropZone
					currentUrl={currentUrl}
					dataUi="VisualDropZone"
					file={file}
					onFileFn={vi.fn()}
				/>,
			),
		);
	try {
		await renderFn(source);
		expect(requestedFn).toHaveBeenCalledOnce();
		const file = new File(
			[
				"replacement",
			],
			"replacement.avif",
			{
				type: "image/avif",
			},
		);
		await renderFn(source, file);
		expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test:replacement");
		expect(stoppedFn).toHaveBeenCalledOnce();
		expect(createFn).toHaveBeenCalledExactlyOnceWith(file);
		expect(revokeFn).not.toHaveBeenCalled();
		await act(async () => {
			Effect.runSync(Deferred.succeed(ready, undefined));
		});
		expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test:replacement");
		await renderFn("/api/media/editor/native-resource");
		expect(host.querySelector("img")?.getAttribute("src")).toBe(
			"/api/media/editor/native-resource",
		);
		expect(revokeFn).toHaveBeenCalledExactlyOnceWith("blob:test:replacement");
		expect(requestedFn).toHaveBeenCalledOnce();
	} finally {
		Effect.runSync(Deferred.succeed(ready, undefined));
		await act(async () => root.unmount());
		host.remove();
		if (createDescriptor === undefined) Reflect.deleteProperty(URL, "createObjectURL");
		else Object.defineProperty(URL, "createObjectURL", createDescriptor);
		if (revokeDescriptor === undefined) Reflect.deleteProperty(URL, "revokeObjectURL");
		else Object.defineProperty(URL, "revokeObjectURL", revokeDescriptor);
	}
});
