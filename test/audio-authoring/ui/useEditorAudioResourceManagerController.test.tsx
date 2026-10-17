import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
// @vitest-environment jsdom

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import type * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { AudioStub } from "~test/audio-authoring/ui/useEditorAudioPreview.test/AudioStub";
import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	importResourcesFn: vi.fn(),
	setCall: 0,
}));

vi.mock("@effect/atom-react", async (importOriginal) => {
	const original = await importOriginal<typeof import("@effect/atom-react")>();
	return {
		...original,
		useAtomSet: () =>
			[
				state.importResourcesFn,
			][state.setCall++ % 1],
		useAtomValue: (atom: Atom.Atom<unknown>) =>
			atom === SoundSettingsAtom
				? original.useAtomValue(SoundSettingsAtom)
				: AsyncResult.initial(),
	};
});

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
		useEditorProjectSearch: () => useTestEditorProjectSearch(useEditorProject()),
	};
});

vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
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
	return (
		<input
			type="file"
			onChange={controller.onFilesChangeFn}
		/>
	);
};

beforeEach(async () => {
	state.importResourcesFn.mockReset();
	state.setCall = 0;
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
	it("owns SFX import, name filtering and lazy preview", async () => {
		expect(controller?.resources.map(({ uid }) => uid)).toEqual([
			"job-start",
		]);

		const file = new File(
			[
				new Uint8Array([
					1,
				]),
			],
			"coin.mp3",
			{
				type: "audio/mpeg",
			},
		);
		const input = document.querySelector("input");
		if (!(input instanceof HTMLInputElement)) throw new Error("Expected SFX file input.");
		Object.defineProperty(input, "files", {
			configurable: true,
			value: [
				file,
			],
		});
		Object.defineProperty(input, "value", {
			configurable: true,
			writable: true,
			value: "coin.mp3",
		});
		await act(async () =>
			input.dispatchEvent(
				new Event("change", {
					bubbles: true,
				}),
			),
		);
		expect(state.importResourcesFn).toHaveBeenCalledWith({
			files: [
				file,
			],
		});
		expect(input.value).toBe("");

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
