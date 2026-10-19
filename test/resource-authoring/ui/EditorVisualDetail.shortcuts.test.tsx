// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./EditorVisualDetail.shortcuts.test/fixture";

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
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		if (projectId === undefined) throw new Error("Missing project identity.");
		return useAtomValue(EditorProjectAtom(projectId));
	},
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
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
		uid: "artwork-resource-a",
	},
	{
		kind: "Image",
		segment: "images",
		uid: "image-resource-a",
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

it.each(surfaces)(
	"retires $kind callbacks across UID, type and project A to B to A",
	async (surface) => {
		const path = pathFn(surface);
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		const other = surfaces.find((entry) => entry.kind !== surface.kind);
		if (other === undefined) throw new Error("Missing peer surface.");
		for (const replacement of [
			path.replace("resource-a", "resource-b"),
			pathFn(other),
			path.replace("visual-a", "visual-b"),
			path.replace("query=keep", "query=new"),
		]) {
			const retainedFn = shortcutFn();
			await f.navigateFn(replacement);
			await f.navigateFn(path);
			const navigate = vi.spyOn(f.router, "navigate");
			navigate.mockClear();
			await act(async () => retainedFn());
			expect(navigate).not.toHaveBeenCalled();
		}
		await act(async () => shortcutFn()());
		expect(f.router.state.location.pathname).toContain(`/${surface.uid}/detail/usage`);
		expect(f.router.state.location.search).toMatchObject({
			filter: "unused",
			query: "keep",
		});
	},
);

it.each(
	surfaces.flatMap((surface) =>
		(
			[
				"Exit",
				"Refresh",
			] as const
		).map((command) => ({
			...surface,
			command,
		})),
	),
)("rejects same-tick $kind sections during $command and preserves settlement", async (surface) => {
	fixture = await createFixtureFn({
		initialPath: pathFn(surface),
	});
	const f = fixture;
	const gate = Promise.withResolvers<void>();
	f.awaitIdleFn.mockImplementation(async () => {
		await gate.promise;
		return {
			type: "success",
			value: undefined,
		};
	});
	const retainedFn = shortcutFn();
	const navigate = vi.spyOn(f.router, "navigate");
	try {
		await act(async () => {
			if (surface.command === "Exit") f.exitFn();
			else f.refreshFn();
			retainedFn();
		});
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
		expect(navigate).not.toHaveBeenCalled();
		expect(f.isPendingFn()).toBe(true);
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	expect(f.admission.isNavigationBlockedFn()).toBe(false);
	if (surface.command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
	else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
	await act(async () => retainedFn());
	expect(navigate).not.toHaveBeenCalled();
	await act(async () => shortcutFn()());
	expect(f.router.state.location.pathname).toContain("/detail/usage");
});

it.each(
	surfaces.flatMap((surface) => {
		const path = pathFn(surface);
		return [
			{
				change: "UID",
				replacement: path.replace("resource-a", "resource-b"),
			},
			{
				change: "project",
				replacement: path.replace("visual-a", "visual-b"),
			},
			{
				change: "search",
				replacement: path.replace("query=keep", "query=new"),
			},
			{
				change: "type",
				replacement: pathFn(surfaces[surface.kind === "Artwork" ? 1 : 0]),
			},
		].map((replacement) => ({
			...surface,
			...replacement,
		}));
	}),
)("rejects $kind callbacks before a pending $change replacement commits", async (surface) => {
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
	expect(f.router.state.location.search.query).toBe(surface.change === "search" ? "new" : "keep");
});

it.each(surfaces)(
	"allows same-resource $kind section supersession and keeps search",
	async (surface) => {
		const path = pathFn(surface);
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: path,
			usageLoaderFn: loaderFn,
		});
		const f = fixture;
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: path.replace("/overview", "/usage"),
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			await act(async () => shortcutFn("n")());
			expect(f.router.state.location.pathname).toContain("/detail/notes");
			expect(f.router.state.location.search).toMatchObject({
				filter: "unused",
				query: "keep",
			});
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		expect(f.router.state.location.pathname).toContain("/detail/notes");
	},
);

it.each(surfaces)(
	"rejects $kind callbacks during departure, after unmount and after deletion",
	async (surface) => {
		const path = pathFn(surface);
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: path,
			outsideLoaderFn: loaderFn,
		});
		const f = fixture;
		const deletedFn = shortcutFn();
		await f.removeResourceFn(surface.uid);
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => deletedFn());
		expect(navigate).not.toHaveBeenCalled();
		await f.navigateFn(path.replace("resource-a", "resource-b"));
		const retainedFn = shortcutFn();
		let departure: Promise<void> | undefined;
		try {
			await act(async () => {
				departure = f.router.navigate({
					href: "/outside",
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			navigate.mockClear();
			await act(async () => retainedFn());
			expect(navigate).not.toHaveBeenCalled();
		} finally {
			await act(async () => {
				gate.resolve();
				await departure;
			});
		}
		navigate.mockClear();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe("/outside");
	},
);

it.each(surfaces)(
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
		await f.navigateFn(path.replace(surface.uid, "missing-resource"));
		expect(f.host.querySelector("textarea")).toBeNull();
		await f.navigateFn(path);
		expect(f.host.querySelector("textarea")).toBeNull();
	},
);
