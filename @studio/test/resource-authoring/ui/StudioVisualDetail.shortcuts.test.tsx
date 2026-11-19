import { VisualDetailUids } from "./StudioVisualDetail.shortcuts.test/fixture";
// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./StudioVisualDetail.shortcuts.test/fixture";

const shortcuts = vi.hoisted(() => ({
	sections: new Map<string, (event: KeyboardEvent) => void>(),
}));
vi.mock("@tanstack/react-hotkeys", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-hotkeys")>()),
	useHotkeys: (
		bindings: ReadonlyArray<{
			readonly hotkey:
				| string
				| {
						readonly key: string;
				  };
			readonly callback: (event: KeyboardEvent) => void;
		}>,
	) => {
		for (const binding of bindings)
			if (typeof binding.hotkey !== "string")
				shortcuts.sections.set(binding.hotkey.key, binding.callback);
	},
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		if (projectId === undefined) throw new Error("Missing project identity.");
		return useAtomValue(StudioProjectAtom(projectId));
	},
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: new Map(),
		options: [],
		searchFn: () => [],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	shortcuts.sections.clear();
});
const surfaces = [
	{
		kind: "Artwork",
		segment: "artwork",
		uid: VisualDetailUids.artworkA,
		peerUid: VisualDetailUids.artworkB,
	},
	{
		kind: "Image",
		segment: "images",
		uid: VisualDetailUids.imageA,
		peerUid: VisualDetailUids.imageB,
	},
] as const;
const pathFn = (surface: (typeof surfaces)[number]) =>
	`/desktop/studio/visual-a/${surface.segment}/${surface.uid}/detail/overview?filter=unused&query=keep`;
const shortcutFn = (key = "u") => {
	const callbackFn = shortcuts.sections.get(key);
	if (callbackFn === undefined) throw new Error(`Missing ${key}.`);
	return () =>
		callbackFn(
			new KeyboardEvent("keydown", {
				key,
				cancelable: true,
			}),
		);
};

it.each([
	surfaces[0],
])("retires $kind callbacks across resource A to B to A", async (surface) => {
	const path = pathFn(surface);
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	const retainedFn = shortcutFn();
	await f.navigateFn(path.replace(`/${surface.uid}/`, `/${surface.peerUid}/`));
	await f.navigateFn(path);
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => shortcutFn()());
	expect(f.router.state.location.pathname).toContain(`/${surface.uid}/detail/usage`);
	expect(f.router.state.location.search).toMatchObject({
		filter: "unused",
		query: "keep",
	});
});

it.each([
	{
		...surfaces[0],
		change: "UID",
		replacement: pathFn(surfaces[0]).replace(
			`/${surfaces[0].uid}/`,
			`/${surfaces[0].peerUid}/`,
		),
	},
	{
		...surfaces[0],
		change: "search",
		replacement: pathFn(surfaces[0]).replace("query=keep", "query=new"),
	},
	{
		...surfaces[1],
		change: "project",
		replacement: pathFn(surfaces[1]).replace("visual-a", "visual-b"),
	},
	{
		...surfaces[1],
		change: "type",
		replacement: pathFn(surfaces[0]),
	},
] as const)(
	"rejects $kind callbacks before a pending $change replacement commits",
	async (surface) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: pathFn(surface),
			usageLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn("n");
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: surface.replacement.replace("/overview", "/usage"),
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			const navigate = vi.spyOn(f.router, "navigate");
			await act(async () => retainedFn());
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		const navigate = vi.spyOn(f.router, "navigate");
		navigate.mockClear();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => shortcutFn("n")());
		expect(f.router.state.location.pathname).toBe(
			surface.replacement.split("?")[0]?.replace("/overview", "/notes"),
		);
		expect(f.router.state.location.search.query).toBe(
			surface.change === "search" ? "new" : "keep",
		);
	},
);

it.each([
	surfaces[0],
])(
	"retains the mounted $kind Notes draft after deletion without admitting actions or leaking another scope",
	async (surface) => {
		const path = pathFn(surface).replace("/overview", "/notes");
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		const draft = f.host.querySelector("textarea");
		if (draft === null) throw new Error("Missing Notes draft.");
		draft.value = "Unsaved Notes text";
		const retainedFn = shortcutFn();
		await f.removeResourceFn(surface.uid);
		expect(f.host.querySelector("textarea")).toBe(draft);
		expect(draft.value).toBe("Unsaved Notes text");
		const edit = f.host.querySelector<HTMLAnchorElement>(
			`[data-action="edit ${surface.kind.toLowerCase()} ${surface.uid}"]`,
		);
		if (edit === null) throw new Error("Missing retained Edit action.");
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => {
			edit.click();
			retainedFn();
			shortcutFn()();
		});
		expect(navigate).not.toHaveBeenCalled();
		await f.navigateFn(path.replace(`/${surface.uid}/`, "/7299/"));
		expect(f.host.querySelector("textarea")).toBeNull();
		await f.navigateFn(path);
		expect(f.host.querySelector("textarea")).toBeNull();
	},
);
