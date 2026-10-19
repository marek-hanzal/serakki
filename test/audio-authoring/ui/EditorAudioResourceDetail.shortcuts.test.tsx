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
import { createFixtureFn } from "./EditorAudioResourceDetail.shortcuts.test/fixture";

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
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrls: () => new Map(),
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
const types = [
	"music",
	"sfx",
] as const;
const pathFn = (type: (typeof types)[number], uid = `${type}-resource-a`, section = "view") =>
	`/desktop/studio/audio-a/${type}/${encodeURIComponent(encodeRouteIdFn(uid))}/${section}`;
const shortcutFn = (key = "d") => {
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

it.each(types)(
	"retires %s callbacks through UID, type, project and edit A to B to A",
	async (type) => {
		const path = pathFn(type);
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		for (const replacement of [
			pathFn(type, `${type}.resource-b`),
			pathFn(type === "music" ? "sfx" : "music"),
			path.replace("audio-a", "audio-b"),
			path.replace("/view", "/edit"),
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
		expect(f.router.state.location.pathname).toBe(path.replace("/view", "/delete"));
	},
);

it.each(
	types.flatMap((type) =>
		(
			[
				"Exit",
				"Refresh",
			] as const
		).map((command) => ({
			type,
			command,
		})),
	),
)(
	"rejects same-tick $type sections during $command and preserves settlement",
	async ({ type, command }) => {
		fixture = await createFixtureFn({
			initialPath: pathFn(type),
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
				if (command === "Exit") f.exitFn();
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
		if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
		else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
		await act(async () => retainedFn());
		expect(navigate).not.toHaveBeenCalled();
		await act(async () => shortcutFn()());
		expect(f.router.state.location.pathname).toBe(pathFn(type).replace("/view", "/delete"));
	},
);

it.each(
	types.flatMap((type) => [
		{
			type,
			change: "UID",
			replacement: pathFn(type, `${type}.resource-b`, "delete"),
		},
		{
			type,
			change: "project",
			replacement: pathFn(type).replace("audio-a", "audio-b").replace("/view", "/delete"),
		},
		{
			type,
			change: "type",
			replacement: pathFn(type === "music" ? "sfx" : "music").replace("/view", "/delete"),
		},
		{
			type,
			change: "edit",
			replacement: pathFn(type).replace("/view", "/edit"),
		},
	]),
)(
	"rejects $type callbacks before a pending $change replacement commits",
	async ({ type, change, replacement }) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: pathFn(type),
			sectionLoaderFn: loaderFn,
		});
		const f = fixture;
		const retainedFn = shortcutFn("v");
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
		if (change === "edit") {
			await act(async () => shortcutFn()());
			expect(navigate).not.toHaveBeenCalled();
			expect(f.host.querySelector('[data-ui="EditorAudioResourceEdit"]')).not.toBeNull();
		} else {
			await act(async () => shortcutFn("v")());
			expect(f.router.state.location.pathname).toBe(replacement.replace("/delete", "/view"));
		}
	},
);

it.each(types)(
	"allows same-resource %s section supersession without late rollback",
	async (type) => {
		const path = pathFn(type);
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: path,
			sectionLoaderFn: loaderFn,
		});
		const f = fixture;
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				pending = f.router.navigate({
					href: path.replace("/view", "/delete"),
				});
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(loaderFn).toHaveBeenCalled());
			await act(async () => shortcutFn("v")());
			expect(f.router.state.location.pathname).toBe(path);
		} finally {
			await act(async () => {
				gate.resolve();
				await pending;
			});
		}
		expect(f.router.state.location.pathname).toBe(path);
	},
);

it.each(types)(
	"rejects %s callbacks after deletion, during departure and after unmount",
	async (type) => {
		const gate = Promise.withResolvers<void>();
		const loaderFn = vi.fn(() => gate.promise);
		fixture = await createFixtureFn({
			initialPath: pathFn(type),
			outsideLoaderFn: loaderFn,
		});
		const f = fixture;
		const deletedFn = shortcutFn();
		await f.removeResourceFn(`${type}-resource-a`);
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => deletedFn());
		expect(navigate).not.toHaveBeenCalled();
		await f.navigateFn(pathFn(type, `${type}.resource-b`));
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

it.each(types)(
	"retains a mounted %s title draft after deletion without granting save or section admission",
	async (type) => {
		fixture = await createFixtureFn({
			initialPath: pathFn(type),
		});
		const f = fixture;
		const retainedFn = shortcutFn();
		await f.navigateFn(pathFn(type, `${type}-resource-a`, "edit"));
		const draft = f.host.querySelector<HTMLInputElement>('[data-ui="EditorTextControlInput"]');
		if (draft === null) throw new Error("Missing title draft.");
		await act(async () => {
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
				draft,
				"Unsaved recording name",
			);
			draft.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await f.removeResourceFn(`${type}-resource-a`);
		expect(f.host.querySelector('[data-ui="EditorTextControlInput"]')).toBe(draft);
		expect(draft.value).toBe("Unsaved recording name");
		expect(f.host.querySelector('[data-ui="EditorDraftUnavailable"]')).not.toBeNull();
		const save = f.host.querySelector<HTMLButtonElement>('[data-action="save changes"]');
		if (save === null) throw new Error("Missing retained Save action.");
		expect(save.disabled).toBe(true);
		const navigate = vi.spyOn(f.router, "navigate");
		await act(async () => {
			retainedFn();
			shortcutFn()();
			save.click();
		});
		expect(navigate).not.toHaveBeenCalled();
		expect(f.router.state.location.pathname).toBe(pathFn(type, `${type}-resource-a`, "edit"));
	},
);
