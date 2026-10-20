// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { AudioStub } from "~test/audio-authoring/ui/useEditorAudioPreview.test/AudioStub";
import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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
			() =>
				({
					config: prepareGameConfigFn(editorTestConfig),
					projectId: "project-one",
					revision: 7,
					resources: [
						{
							uid: "opening-theme",
							title: "opening-theme",
							size: 47,
							type: "music",
							version: "1",
						},
						{
							uid: "job-start",
							title: "Gentle bell",
							size: 23,
							type: "sfx",
							version: "1",
						},
					],
				}) as const,
			[],
		);
	return {
		useEditorProject,
	};
});
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => {
	const useEditorProject = () =>
		useMemo(
			() =>
				({
					config: prepareGameConfigFn(editorTestConfig),
					projectId: "project-one",
					revision: 7,
					resources: [
						{
							uid: "opening-theme",
							title: "opening-theme",
							size: 47,
							type: "music",
							version: "1",
						},
						{
							uid: "job-start",
							title: "Gentle bell",
							size: 23,
							type: "sfx",
							version: "1",
						},
					],
				}) as const,
			[],
		);
	return {
		useEditorProjectSearch: () => useTestEditorProjectSearch(useEditorProject()),
	};
});

vi.mock("~/authoring-session/ui/useResourceUrls", () => ({
	useResourceUrls: () =>
		new Map([
			[
				"job-start",
				"serakki://app/editor/resource?resourceUid=job-start",
			],
		]),
}));

import { useEditorAudioResourceManagerController } from "~/audio-authoring/ui/useEditorAudioResourceManagerController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

let root: ReturnType<typeof createRoot> | undefined;
let registry: AtomRegistry.AtomRegistry;
let controller: ReturnType<typeof useEditorAudioResourceManagerController> | undefined;

const Probe = () => {
	controller = useEditorAudioResourceManagerController({
		type: "sfx",
	});
	return null;
};

beforeEach(async () => {
	registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(SoundSettingsAtom, {
		...defaultSoundSettings,
		master: 80,
	});
	AudioStub.instances = [];
	AudioStub.initialPlayResult = undefined;
	AudioStub.initialDuration = 1;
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

describe("useEditorAudioResourceManagerController", () => {
	it("owns SFX name filtering and lazy preview", async () => {
		expect(controller?.resources.map(({ uid }) => uid)).toEqual([
			"job-start",
		]);

		await act(async () => controller?.togglePlaybackFn("job-start"));
		expect(AudioStub.instances[0]?.src).toContain("resourceUid=job-start");
		expect(AudioStub.instances[0]?.volume).toBeCloseTo(0.8);

		await act(async () => controller?.setQueryFn("Gentle bell"));
		expect(controller?.resources.map(({ uid }) => uid)).toEqual([
			"job-start",
		]);
		await act(async () => controller?.setQueryFn("opening"));
		expect(controller?.resources).toEqual([]);
	});
});
