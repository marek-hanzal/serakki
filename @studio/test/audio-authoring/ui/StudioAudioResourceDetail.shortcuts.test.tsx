import { AudioDetailUids } from "./StudioAudioResourceDetail.shortcuts.test/fixture";
// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./StudioAudioResourceDetail.shortcuts.test/fixture";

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
vi.mock("~studio/authoring-session/ui/useResourceUrls", () => ({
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
const pathFn = (
	type: (typeof types)[number],
	uid = type === "music" ? AudioDetailUids.musicA : AudioDetailUids.sfxA,
	section = "view",
) => `/desktop/studio/audio-a/${type}/${uid}/${section}`;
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

it.each([
	"music",
] as const)(
	"retires %s callbacks through UID, type, project and edit A to B to A",
	async (type) => {
		const path = pathFn(type);
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		for (const replacement of [
			pathFn(type, type === "music" ? AudioDetailUids.musicB : AudioDetailUids.sfxB),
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

it.each([
	{
		type: "music",
		change: "UID",
		replacement: pathFn("music", AudioDetailUids.musicB, "delete"),
	},
	{
		type: "music",
		change: "type",
		replacement: pathFn("sfx").replace("/view", "/delete"),
	},
	{
		type: "music",
		change: "edit",
		replacement: pathFn("music").replace("/view", "/edit"),
	},
	{
		type: "sfx",
		change: "project",
		replacement: pathFn("sfx").replace("audio-a", "audio-b").replace("/view", "/delete"),
	},
] as const)(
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
			expect(f.host.querySelector('[data-ui="StudioAudioResourceEdit"]')).not.toBeNull();
		} else {
			await act(async () => shortcutFn("v")());
			expect(f.router.state.location.pathname).toBe(replacement.replace("/delete", "/view"));
		}
	},
);

it.each([
	"music",
] as const)(
	"retains a mounted %s title draft after deletion without granting save or section admission",
	async (type) => {
		fixture = await createFixtureFn({
			initialPath: pathFn(type),
		});
		const f = fixture;
		const retainedFn = shortcutFn();
		await f.navigateFn(
			pathFn(type, type === "music" ? AudioDetailUids.musicA : AudioDetailUids.sfxA, "edit"),
		);
		const draft = f.host.querySelector<HTMLInputElement>('[data-ui="StudioTextControlInput"]');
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
		await f.removeResourceFn(type === "music" ? AudioDetailUids.musicA : AudioDetailUids.sfxA);
		expect(f.host.querySelector('[data-ui="StudioTextControlInput"]')).toBe(draft);
		expect(draft.value).toBe("Unsaved recording name");
		expect(f.host.querySelector('[data-ui="StudioDraftUnavailable"]')).not.toBeNull();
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
		expect(f.router.state.location.pathname).toBe(
			pathFn(type, type === "music" ? AudioDetailUids.musicA : AudioDetailUids.sfxA, "edit"),
		);
	},
);
