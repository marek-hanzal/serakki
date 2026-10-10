import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
// @vitest-environment jsdom

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer)));
afterAll(() => RendererRuntime.dispose());

import * as AsyncResult from "effect/reactivity/AsyncResult";
import { act, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	importResourcesFn: vi.fn(),
	setCall: 0,
	valueCall: 0,
}));

vi.mock("@effect/atom-react", async (importOriginal) => ({
	...(await importOriginal<typeof import("@effect/atom-react")>()),
	useAtomSet: () =>
		[
			state.importResourcesFn,
		][state.setCall++ % 1],
	useAtomValue: () =>
		state.valueCall++ % 2 === 1
			? {
					master: 80,
					music: 100,
					sfx: 100,
				}
			: AsyncResult.initial(),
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

class AudioStub extends EventTarget {
	static instances: AudioStub[] = [];
	readonly src: string;
	paused = true;
	currentTime = 0;
	duration = 1;
	volume = 1;
	readonly load = vi.fn();
	readonly removeAttribute = vi.fn();

	constructor(src: string) {
		super();
		this.src = src;
		AudioStub.instances.push(this);
	}

	readonly play = vi.fn(async () => {
		this.paused = false;
		this.dispatchEvent(new Event("play"));
	});

	readonly pause = vi.fn(() => {
		this.paused = true;
		this.dispatchEvent(new Event("pause"));
	});
}

let root: ReturnType<typeof createRoot> | undefined;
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
	state.valueCall = 0;
	AudioStub.instances = [];
	vi.stubGlobal("Audio", AudioStub);
	const container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	await act(async () => root?.render(<Probe />));
});

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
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
