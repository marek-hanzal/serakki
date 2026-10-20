// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./TemplateSectionBar.shortcuts.test/fixture";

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
// This suite proves routed draft/admission ownership; Board cells have their own interaction regressions.
vi.mock("~/board-authoring/ui/BoardGrid", () => ({
	BoardGrid: () => null,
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
const modes = [
	"detail",
	"form",
	"new",
] as const;
const pathFn = (mode: (typeof modes)[number], uid = "initial", section = "general") =>
	`/desktop/studio/template-a/templates/${mode === "new" ? "new" : `${encodeURIComponent(encodeRouteIdFn(uid))}/${mode}`}/${section}`;
const shortcutFn = (key = "b") => {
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
	{
		mode: "detail",
		change: "project",
		replacement: pathFn("detail").replace("template-a", "template-b"),
	},
	{
		mode: "form",
		change: "UID new",
		replacement: pathFn("form", "new"),
	},
	{
		mode: "new",
		change: "form",
		replacement: pathFn("form"),
	},
] as const)(
	"retires a $mode shortcut after a $change round trip",
	async ({ mode, replacement }) => {
		const path = pathFn(mode);
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		const retainedFn = shortcutFn();
		await f.navigateFn(replacement);
		await f.navigateFn(path);
		const navigate = vi.spyOn(f.router, "navigate");
		navigate.mockClear();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => shortcutFn()());
		expect(f.router.state.location.pathname).toBe(path.replace("/general", "/board"));
	},
);

it.each([
	{
		mode: "detail",
		change: "project",
		replacement: pathFn("detail", "initial", "board").replace("template-a", "template-b"),
	},
	{
		mode: "form",
		change: "UID new",
		replacement: pathFn("form", "new", "board"),
	},
	{
		mode: "new",
		change: "form",
		replacement: pathFn("form", "new", "board"),
	},
] as const)(
	"rejects $mode callbacks before a pending $change replacement commits",
	async ({ mode, replacement }) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: pathFn(mode),
			sectionLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn("g");
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: replacement,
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
		await act(async () => shortcutFn("g")());
		expect(f.router.state.location.pathname).toBe(replacement.replace("/board", "/general"));
	},
);
