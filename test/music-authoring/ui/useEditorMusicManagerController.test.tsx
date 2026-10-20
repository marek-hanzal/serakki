// @vitest-environment jsdom
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { createSimpleItem } from "~test/game-config-validation/support/gameValidationTestSource";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import type * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { AudioStub } from "~test/audio-authoring/ui/useEditorAudioPreview.test/AudioStub";
import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(
	(): {
		playlistMusicFn: ReturnType<typeof vi.fn>;
		detailMusic: string | undefined;
	} => ({
		playlistMusicFn: vi.fn(),
		detailMusic: undefined,
	}),
);

vi.mock("@effect/atom-react", async (importOriginal) => {
	const original = await importOriginal<typeof import("@effect/atom-react")>();
	return {
		...original,
		useAtomSet: () => state.playlistMusicFn,
		useAtomValue: (atom: Atom.Atom<unknown>) =>
			atom === SoundSettingsAtom
				? original.useAtomValue(SoundSettingsAtom)
				: AsyncResult.initial(),
	};
});

vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@tanstack/react-router")>();
	const router = actual.createRouter({
		routeTree: actual.createRootRoute(),
	});
	return {
		...actual,
		useRouter: () => router,
	};
});

vi.mock("~/resource-authoring/ui/useEditorResourceImport", () => ({
	useEditorResourceImport: () => ({
		filesInputRef: {
			current: null,
		},
		importDisabled: false,
		importPending: false,
		isImportPendingFn: () => false,
		onFilesChangeFn: () => undefined,
		openFilesImportFn: () => undefined,
	}),
}));

vi.mock("~/authoring-session/ui/useEditorProject", () => {
	const useEditorProject = () =>
		useMemo(
			() => ({
				config: {
					...prepareGameConfigFn(editorTestConfig),
					itemById:
						state.detailMusic === undefined
							? new Map()
							: new Map([
									[
										"tavern-uid",
										{
											...createSimpleItem("tavern-uid"),
											uid: "tavern-uid",
											title: "Tavern",
											music: state.detailMusic,
											lines: [],
										},
									],
								]),
					music: {
						playlist: [
							"opening-theme",
						],
					},
				},
				projectId: "project-one",
				revision: 7,
				resources: [
					{
						uid: "opening-theme",
						title: "opening-theme",
						size: 47,
						type: "music" as const,
						version: "1",
					},
					{
						uid: "battle-march",
						title: "battle-march",
						size: 47,
						type: "music" as const,
						version: "1",
					},
				],
			}),
			[
				state.detailMusic,
			],
		);
	return {
		useEditorProject,
	};
});
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => {
	const useEditorProject = () =>
		useMemo(
			() => ({
				config: {
					...prepareGameConfigFn(editorTestConfig),
					itemById:
						state.detailMusic === undefined
							? new Map()
							: new Map([
									[
										"tavern-uid",
										{
											...createSimpleItem("tavern-uid"),
											uid: "tavern-uid",
											title: "Tavern",
											music: state.detailMusic,
											lines: [],
										},
									],
								]),
					music: {
						playlist: [
							"opening-theme",
						],
					},
				},
				projectId: "project-one",
				revision: 7,
				resources: [
					{
						uid: "opening-theme",
						title: "opening-theme",
						size: 47,
						type: "music" as const,
						version: "1",
					},
					{
						uid: "battle-march",
						title: "battle-march",
						size: 47,
						type: "music" as const,
						version: "1",
					},
				],
			}),
			[
				state.detailMusic,
			],
		);
	return {
		useEditorProjectSearch: () => useTestEditorProjectSearch(useEditorProject()),
	};
});

vi.mock("~/authoring-session/ui/useResourceUrls", () => ({
	useResourceUrls: () =>
		new Map([
			[
				"opening-theme",
				"serakki://app/editor/resource?resourceUid=opening-theme",
			],
			[
				"battle-march",
				"serakki://app/editor/resource?resourceUid=battle-march",
			],
		]),
}));

import { useEditorMusicManagerController } from "~/music-authoring/ui/useEditorMusicManagerController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

let root: ReturnType<typeof createRoot> | undefined;
let registry: AtomRegistry.AtomRegistry;
let controller: ReturnType<typeof useEditorMusicManagerController> | undefined;

const Probe = () => {
	controller = useEditorMusicManagerController();
	return null;
};

beforeEach(async () => {
	state.playlistMusicFn.mockReset();
	state.detailMusic = undefined;
	registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(SoundSettingsAtom, {
		...defaultSoundSettings,
		master: 80,
	});
	AudioStub.instances = [];
	AudioStub.initialPlayResult = undefined;
	AudioStub.initialDuration = 120;
	vi.stubGlobal("Audio", AudioStub);
	const container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	await act(async () =>
		root?.render(
			<RegistryContext.Provider value={registry}>
				<Probe />
			</RegistryContext.Provider>,
		),
	);
});

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	registry.dispose();
	controller = undefined;
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

describe("useEditorMusicManagerController", () => {
	it("searches Music and plays one lazy URL at the selected volume", async () => {
		await act(async () => controller?.setQueryFn("battle"));
		expect(controller?.music.map(({ uid }) => uid)).toEqual([
			"battle-march",
		]);

		await act(async () => controller?.togglePlaybackFn("battle-march"));
		const audio = AudioStub.instances[0];
		expect(audio?.src).toContain("resourceUid=battle-march");
		expect(audio?.play).toHaveBeenCalledOnce();
		expect(controller?.playing).toBe(true);

		await act(async () => controller?.setVolumeFn(35));
		expect(audio?.volume).toBeCloseTo(0.28);
		expect(controller?.volume).toBe(35);

		await act(async () => controller?.togglePlaybackFn("battle-march"));
		expect(audio?.pause).toHaveBeenCalledOnce();
		expect(controller?.playing).toBe(false);
	});

	it("filters the searched Music collection by playlist membership", async () => {
		expect(controller?.music.map(({ uid }) => uid)).toEqual([
			"opening-theme",
			"battle-march",
		]);

		await act(async () => controller?.setViewFn("playlist"));
		expect(controller?.music.map(({ uid }) => uid)).toEqual([
			"opening-theme",
		]);

		await act(async () => controller?.setViewFn("unused"));
		expect(controller?.music.map(({ uid }) => uid)).toEqual([
			"battle-march",
		]);

		await act(async () => controller?.setQueryFn("opening"));
		expect(controller?.music).toEqual([]);
	});

	it("keeps item-only music out of Unused without adding it to the global playlist", async () => {
		state.detailMusic = "battle-march";
		await act(async () =>
			root?.render(
				<RegistryContext.Provider value={registry}>
					<Probe />
				</RegistryContext.Provider>,
			),
		);
		await act(async () => controller?.setViewFn("unused"));
		expect(controller?.music).toEqual([]);
		expect(controller?.playlistResourceUids.has("battle-march")).toBe(false);
	});
	it("tracks playback, seeks through the active row, and disposes on departure", async () => {
		await act(async () => controller?.togglePlaybackFn("battle-march"));
		const audio = AudioStub.instances[0];
		if (audio === undefined) throw new Error("Expected a Music preview audio element.");

		await act(async () => audio.dispatchEvent(new Event("loadedmetadata")));
		audio.currentTime = 30;
		await act(async () => audio.dispatchEvent(new Event("timeupdate")));
		expect(controller?.playbackProgress).toBe(0.25);

		await act(async () => controller?.seekPlaybackFn("battle-march", 0.75));
		expect(audio.currentTime).toBe(90);
		expect(controller?.playbackProgress).toBe(0.75);

		await act(async () => root?.unmount());
		root = undefined;
		expect(audio.pause).toHaveBeenCalledOnce();
		expect(audio.removeAttribute).toHaveBeenCalledWith("src");
	});
});
