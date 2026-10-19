// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { EditorResourceThumbnail } from "~/authoring-form/ui/EditorResourceThumbnail";

const source = vi.hoisted<{
	projectId: string;
	resources: readonly ProjectResourceSchema.Type[];
	urls: Map<string, MediaUrl>;
	requestedUids: Array<string | undefined>;
}>(() => ({
	projectId: "one",
	resources: [],
	urls: new Map(),
	requestedUids: [],
}));
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: (uid: string | undefined) => {
		source.requestedUids.push(uid);
		return uid === undefined ? undefined : source.urls.get(uid);
	},
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		projectId: source.projectId,
		resources: source.resources,
	}),
}));
const resourceFn = (
	uid: string,
	type: ProjectResourceSchema.Type["type"],
): ProjectResourceSchema.Type => ({
	uid,
	type,
	title: uid,
	size: 1,
	version: "v1",
});
const roots: Array<ReturnType<typeof createRoot>> = [];
beforeEach(() => {
	source.projectId = "one";
	source.resources = [
		resourceFn("hero", "image"),
	];
});
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	source.urls.clear();
	source.requestedUids = [];
});
const createViewFn = () => {
	const host = document.createElement("div");
	const root = createRoot(host);
	roots.push(root);
	return {
		host,
		root,
		renderFn: async (uid: string | undefined) =>
			act(async () => root.render(<EditorResourceThumbnail resourceUid={uid} />)),
	};
};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

it("keeps a failed media identity hidden until resource replacement and admits the new renewable image", async () => {
	const { host, renderFn: renderResourceFn } = createViewFn();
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
		source.urls.set("hero", url);
		await renderResourceFn("hero");
	};
	await renderFn(failed);
	expect(host.querySelector("img")).toBeNull();
	expect(readFn).toHaveBeenCalledOnce();
	await renderFn({
		...failed,
	});
	expect(host.querySelector("img")).toBeNull();
	expect(readFn).toHaveBeenCalledOnce();
	await renderFn(current);
	expect(host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/hero-v2.avif");
	expect(readFn).toHaveBeenCalledTimes(2);
	await act(async () => host.querySelector("img")?.dispatchEvent(new Event("load")));
	await renderFn("/api/media/editor/native-resource");
	expect(host.querySelector("img")?.getAttribute("src")).toBe(
		"/api/media/editor/native-resource",
	);
	expect(readFn).toHaveBeenCalledTimes(2);
});

it("retires the selected image and keeps audio metadata-only across UID and project type changes", async () => {
	const interruptedFn = vi.fn(),
		audioReadFn = vi.fn();
	source.resources = [
		resourceFn("hero", "image"),
		resourceFn("track", "music"),
	];
	source.urls.set("hero", {
		key: "one/hero/v1",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/pending.avif").pipe(
				Effect.onInterrupt(() => Effect.sync(interruptedFn)),
			),
	});
	const audio: MediaUrl = {
		key: "audio",
		useFx: () => Effect.sync(audioReadFn).pipe(Effect.andThen(Effect.never)),
	};
	source.urls.set("track", audio);
	const { host, renderFn } = createViewFn();
	await renderFn("hero");
	expect(host.querySelector("img")?.getAttribute("src")).toBe("https://cdn.test/pending.avif");
	await renderFn("track");
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(source.requestedUids.at(-1)).toBeUndefined();
	expect(host.querySelector("img")).toBeNull();
	expect(audioReadFn).not.toHaveBeenCalled();
	// Resource types are immutable in one project; another project may reuse the same UID.
	source.projectId = "two";
	source.resources = [
		resourceFn("hero", "sfx"),
	];
	source.urls.set("hero", audio);
	await renderFn("hero");
	expect(source.requestedUids.at(-1)).toBeUndefined();
	expect(host.querySelector("img")).toBeNull();
	expect(audioReadFn).not.toHaveBeenCalled();
	source.projectId = "three";
	source.resources = [
		resourceFn("hero", "image"),
		resourceFn("cover", "artwork"),
	];
	source.urls.set("hero", "/hero-v2.avif");
	source.urls.set("cover", "/cover.avif");
	await renderFn("hero");
	expect(host.querySelector("img")?.getAttribute("src")).toBe("/hero-v2.avif");
	await renderFn("cover");
	expect(source.requestedUids.at(-1)).toBe("cover");
	expect(host.querySelector("img")?.getAttribute("src")).toBe("/cover.avif");
	await renderFn(undefined);
	expect(source.requestedUids.at(-1)).toBeUndefined();
	expect(host.querySelector("img")).toBeNull();
	expect(audioReadFn).not.toHaveBeenCalled();
});
