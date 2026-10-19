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

it("retires a pending CDN preview and releases each draft blob on replacement, discard and unmount", async () => {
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
	const createFn = vi
		.fn()
		.mockReturnValueOnce("blob:test:replacement")
		.mockReturnValueOnce("blob:test:second")
		.mockReturnValueOnce("blob:test:third");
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
	let mounted = true;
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
		// Canonical URL/callback publications do not replace the exact File's blob lease.
		await renderFn("/api/media/editor/updated-native-resource", file);
		expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test:replacement");
		expect(createFn).toHaveBeenCalledOnce();
		expect(revokeFn).not.toHaveBeenCalled();
		const nextFile = new File(
			[
				"second",
			],
			"second.avif",
			{
				type: "image/avif",
			},
		);
		await renderFn("/api/media/editor/updated-native-resource", nextFile);
		expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test:second");
		expect(createFn).toHaveBeenLastCalledWith(nextFile);
		expect(revokeFn).toHaveBeenCalledExactlyOnceWith("blob:test:replacement");
		await renderFn("/api/media/editor/native-resource");
		expect(host.querySelector("img")?.getAttribute("src")).toBe(
			"/api/media/editor/native-resource",
		);
		expect(revokeFn.mock.calls).toEqual([
			[
				"blob:test:replacement",
			],
			[
				"blob:test:second",
			],
		]);
		expect(requestedFn).toHaveBeenCalledOnce();
		await renderFn("/api/media/editor/native-resource", file);
		expect(host.querySelector("img")?.getAttribute("src")).toBe("blob:test:third");
		expect(createFn).toHaveBeenCalledTimes(3);
		await act(async () => root.unmount());
		mounted = false;
		expect(revokeFn.mock.calls).toEqual([
			[
				"blob:test:replacement",
			],
			[
				"blob:test:second",
			],
			[
				"blob:test:third",
			],
		]);
	} finally {
		Effect.runSync(Deferred.succeed(ready, undefined));
		if (mounted) await act(async () => root.unmount());
		host.remove();
		if (createDescriptor === undefined) Reflect.deleteProperty(URL, "createObjectURL");
		else Object.defineProperty(URL, "createObjectURL", createDescriptor);
		if (revokeDescriptor === undefined) Reflect.deleteProperty(URL, "revokeObjectURL");
		else Object.defineProperty(URL, "revokeObjectURL", revokeDescriptor);
	}
});

it("finishes a file drop without inventing a preview when the parent declines its file", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const onFileFn = vi.fn();
	const file = new File(
		[
			"draft",
		],
		"dropped.png",
		{
			type: "image/png",
		},
	);
	try {
		await act(async () =>
			root.render(
				<EditorVisualDropZone
					currentUrl="/accepted.avif"
					dataUi="VisualDropZone"
					onFileFn={onFileFn}
				/>,
			),
		);
		const button = host.querySelector("button");
		if (button === null) throw new Error("Missing drop zone.");
		await act(async () =>
			button.dispatchEvent(
				new Event("dragenter", {
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(button.dataset.uiDragging).toBe("true");
		await act(async () =>
			button.dispatchEvent(
				new Event("dragleave", {
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(button.dataset.uiDragging).toBe("false");
		await act(async () =>
			button.dispatchEvent(
				new Event("dragenter", {
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		const drop = new Event("drop", {
			bubbles: true,
			cancelable: true,
		});
		Object.defineProperty(drop, "dataTransfer", {
			value: {
				files: {
					item: () => file,
				},
			},
		});
		await act(async () => button.dispatchEvent(drop));
		expect(drop.defaultPrevented).toBe(true);
		expect(onFileFn).toHaveBeenCalledExactlyOnceWith(file);
		expect(button.dataset.uiDragging).toBe("false");
		expect(host.querySelector("img")?.getAttribute("src")).toBe("/accepted.avif");
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
