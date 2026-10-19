// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";

const sources = vi.hoisted(() => new Map<string, MediaUrl>());
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: (uid: string | undefined) => (uid === undefined ? undefined : sources.get(uid)),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	sources.clear();
});
const resourceUids: ItemSchema.Type["artwork"]["default"] = [
	"background",
	"foreground",
];
const createViewFn = () => {
	const host = document.createElement("div");
	const root = createRoot(host);
	roots.push(root);
	return {
		host,
		root,
		renderFn: async (uids: ItemSchema.Type["artwork"]["default"] = resourceUids) =>
			act(async () => root.render(<EditorItemThumbnail resourceUids={uids} />)),
	};
};

it("waits for the complete artwork pair and retains its failure until a media identity changes", async () => {
	const readFn = vi.fn();
	const foreground: MediaUrl = {
		key: "project/foreground/v1",
		useFx: (consumeFx) =>
			Effect.sync(readFn).pipe(
				Effect.andThen(consumeFx("https://cdn.test/foreground-v1.avif")),
			),
	};
	sources.set("background", "/background.avif");
	const { host, renderFn } = createViewFn();
	await renderFn();
	expect(host.querySelector("img")).toBeNull();
	sources.set("foreground", foreground);
	await renderFn();
	expect(Array.from(host.querySelectorAll("img"), (image) => image.getAttribute("src"))).toEqual([
		"/background.avif",
		"https://cdn.test/foreground-v1.avif",
	]);
	await act(async () => host.querySelectorAll("img")[1].dispatchEvent(new Event("error")));
	expect(host.querySelector("img")).toBeNull();
	expect(readFn).toHaveBeenCalledOnce();
	sources.set("foreground", {
		...foreground,
	});
	await renderFn([
		...resourceUids,
	]);
	expect(host.querySelector("img")).toBeNull();
	expect(readFn).toHaveBeenCalledOnce();
	sources.set("foreground", {
		key: "project/foreground/v2",
		useFx: (consumeFx) => consumeFx("https://cdn.test/foreground-v2.avif"),
	});
	await renderFn();
	expect(host.querySelectorAll("img")).toHaveLength(2);
	expect(host.querySelectorAll("img")[1].getAttribute("src")).toBe(
		"https://cdn.test/foreground-v2.avif",
	);
	await act(async () =>
		host.querySelectorAll("img").forEach((image) => image.dispatchEvent(new Event("load"))),
	);
	sources.delete("foreground");
	await renderFn([
		"background",
	]);
	expect(host.querySelectorAll("img")).toHaveLength(1);
	expect(host.querySelector("img")?.getAttribute("src")).toBe("/background.avif");
});

it("retires a failed old pair before its completion observer can mark the replacement as failed", async () => {
	const old: MediaUrl = {
		key: "project/old/v1",
		useFx: () => Effect.fail(new Error("Old image failed.")),
	};
	const current: MediaUrl = {
		key: "project/current/v1",
		useFx: (consumeFx) => consumeFx("https://cdn.test/current.avif"),
	};
	const { host, root } = createViewFn();
	sources.set("background", old);
	sources.set("foreground", old);
	act(() => root.render(<EditorItemThumbnail resourceUids={resourceUids} />));
	sources.set("background", current);
	sources.set("foreground", current);
	act(() => root.render(<EditorItemThumbnail resourceUids={resourceUids} />));
	await act(async () => {
		await Promise.resolve();
	});
	expect(Array.from(host.querySelectorAll("img"), (image) => image.getAttribute("src"))).toEqual([
		"https://cdn.test/current.avif",
		"https://cdn.test/current.avif",
	]);
	const retiredImages = Array.from(host.querySelectorAll("img"));
	await act(async () => root.unmount());
	roots.splice(roots.indexOf(root), 1);
	await act(async () =>
		retiredImages.forEach((image) => image.dispatchEvent(new Event("error"))),
	);
	expect(host.textContent).toBe("");
});
