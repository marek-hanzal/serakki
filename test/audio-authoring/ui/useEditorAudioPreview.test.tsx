import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

import { act, useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AudioStub } from "./useEditorAudioPreview.test/AudioStub";
import { useEditorAudioPreview } from "~/audio-authoring/ui/useEditorAudioPreview";
import { ProjectResourceUrlProvider } from "~/authoring-session/ui/ResourceUrlSession";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectProvider, useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { readProjectResourceUrlFn } from "~/project-resource/fn/readProjectResourceUrlFn";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

let root: Root | undefined;
let registry: AtomRegistry.AtomRegistry;
let loaded: ProjectPayloadSchema.Type;
let preview: useEditorAudioPreview.Output;
const resourceFn = (
	uid: string,
	version = "1",
	type: "music" | "sfx" = "music",
): ProjectResourceSchema.Type => ({
	uid,
	version,
	type,
	title: uid,
	size: 100,
});
const urlFn = (resourceUid: string, version = "1") =>
	readProjectResourceUrlFn({
		apiBaseUrl: "http://localhost/api",
		projectId: "preview-project",
		resourceUid,
		version,
	});
const Probe = ({ type }: { type: "music" | "sfx" }) => {
	const { resources } = useEditorProject();
	const resourceUids = useMemo(
		() =>
			resources.filter((resource) => resource.type === type).map((resource) => resource.uid),
		[
			resources,
			type,
		],
	);
	preview = useEditorAudioPreview({
		resourceUids,
		type,
	});
	return null;
};
const renderFn = async (type: "music" | "sfx" = "music") =>
	act(async () =>
		root?.render(
			<RegistryContext.Provider value={registry}>
				<EditorProjectProvider loaded={loaded}>
					<ProjectResourceUrlProvider>
						<Probe type={type} />
					</ProjectResourceUrlProvider>
				</EditorProjectProvider>
			</RegistryContext.Provider>,
		),
	);
const publishResourcesFn = (resources: ProjectPayloadSchema.Type["resources"]) =>
	act(async () =>
		registry.set(EditorProjectAtom(loaded.projectId), {
			project: {
				...loaded,
				resources,
			},
		}),
	);
const playFn = async (uid = "track") => {
	await act(async () => preview.togglePlaybackFn(uid));
	return AudioStub.instances.at(-1)!;
};
const pendingPlayFn = async (attempt: "initial" | "resume") => {
	let rejectPlayFn!: (cause: DOMException) => void;
	const pending = new Promise<void>((_resolveFn, rejectFn) => {
		rejectPlayFn = rejectFn;
	});
	if (attempt === "initial") AudioStub.initialPlayResult = pending;
	await renderFn();
	const audio = await playFn();
	if (attempt === "resume") {
		await act(async () => preview.togglePlaybackFn("track"));
		audio.playResult = pending;
		await act(async () => preview.togglePlaybackFn("track"));
	}
	return {
		audio,
		rejectPlayFn,
	};
};
const expectDisposedFn = (audio: AudioStub) => {
	expect(audio.pause).toHaveBeenCalledTimes(1);
	expect(audio.removeAttribute).toHaveBeenCalledExactlyOnceWith("src");
	expect(audio.load).toHaveBeenCalledTimes(1);
};
const expectResetFn = () => {
	expect(preview.activeResourceUid).toBeUndefined();
	expect(preview.playing).toBe(false);
	expect(preview.playbackProgress).toBe(0);
	expect(preview.playbackError).toBeUndefined();
};
beforeAll(() => {
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effect(
				ProjectResourceUrls,
				createHttpProjectResourceUrlsFx({
					baseUrl: "http://localhost/api",
				}),
			),
		),
	);
});
afterAll(() => RendererRuntime.dispose());

beforeEach(() => {
	registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(SoundSettingsAtom, {
		...defaultSoundSettings,
		master: 80,
	});
	loaded = {
		projectId: "preview-project",
		title: "Preview project",
		revision: 1,
		createdAtMs: 1,
		updatedAtMs: 1,
		version: {
			major: 1,
			minor: 0,
		},
		config: prepareGameConfigFn(editorTestConfig),
		resources: [
			resourceFn("track"),
			resourceFn("other"),
		],
	};
	AudioStub.instances = [];
	AudioStub.initialPlayResult = undefined;
	vi.stubGlobal("Audio", AudioStub);
	const container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});
afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	registry.dispose();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

describe("Editor audio preview resource ownership", () => {
	it.each([
		"initial",
		"resume",
	] as const)("ignores an intentionally paused %s play rejection", async (attempt) => {
		const { audio, rejectPlayFn } = await pendingPlayFn(attempt);
		await act(async () => preview.togglePlaybackFn("track"));
		expect(preview.playing).toBe(false);
		await act(async () => rejectPlayFn(new DOMException("Paused preview", "AbortError")));
		expect(preview.playbackError).toBeUndefined();
		audio.playResult = undefined;
		await act(async () => preview.togglePlaybackFn("track"));
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
	});

	it.each([
		"initial",
		"resume",
	] as const)("keeps a newer resume when a paused %s play rejects later", async (attempt) => {
		const { audio, rejectPlayFn } = await pendingPlayFn(attempt);
		await act(async () => preview.togglePlaybackFn("track"));
		audio.playResult = undefined;
		await act(async () => preview.togglePlaybackFn("track"));
		await act(async () => rejectPlayFn(new DOMException("Paused preview", "AbortError")));
		expect(audio.paused).toBe(false);
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
	});

	it.each([
		"initial",
		"resume",
	] as const)(
		"reports a current %s play rejection even when it is AbortError",
		async (attempt) => {
			const { rejectPlayFn } = await pendingPlayFn(attempt);
			await act(async () =>
				rejectPlayFn(new DOMException("Current preview failed", "AbortError")),
			);
			expect(preview.playing).toBe(false);
			expect(preview.playbackError).toContain("Current preview failed");
		},
	);

	it("retires deleted Music and clears its playback state through real URL publication", async () => {
		await renderFn();
		expect(AudioStub.instances).toHaveLength(0);
		const audio = await playFn();
		await act(async () => {
			audio.currentTime = 5;
			audio.dispatchEvent(new Event("loadedmetadata"));
			audio.dispatchEvent(new Event("timeupdate"));
		});
		expect(preview.playing).toBe(true);
		expect(preview.playbackProgress).toBe(0.5);
		await act(async () => {
			audio.dispatchEvent(new Event("error"));
			audio.dispatchEvent(new Event("play"));
		});
		expect(preview.playbackError).toBeDefined();
		await publishResourcesFn([]);
		expectDisposedFn(audio);
		expectResetFn();
		await act(async () => {
			audio.dispatchEvent(new Event("play"));
			audio.dispatchEvent(new Event("error"));
		});
		expectResetFn();
		await act(async () => root?.unmount());
		root = undefined;
		expectDisposedFn(audio);
	});

	it("retires a replaced SFX version and lazily uses the new URL on explicit play", async () => {
		loaded = {
			...loaded,
			resources: [
				resourceFn("track", "1", "sfx"),
			],
		};
		await renderFn("sfx");
		await act(async () => preview.setVolumeFn(30));
		const first = await playFn();
		expect(first.src).toBe(urlFn("track"));
		await publishResourcesFn([
			resourceFn("track", "2", "sfx"),
		]);
		expectDisposedFn(first);
		expectResetFn();
		expect(AudioStub.instances).toHaveLength(1);
		const second = await playFn();
		expect(second.src).toBe(urlFn("track", "2"));
		expect(second.volume).toBeCloseTo(0.24);
		expect(preview.playing).toBe(true);
		await act(async () => {
			first.dispatchEvent(new Event("pause"));
			first.dispatchEvent(new Event("error"));
		});
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
	});

	it("keeps an unchanged active URL across catalog publications and unrelated resource changes", async () => {
		await renderFn();
		const audio = await playFn();
		await publishResourcesFn([
			...loaded.resources.map((resource) => ({
				...resource,
				title: "Renamed",
			})),
			resourceFn("new"),
		]);
		await publishResourcesFn([
			resourceFn("track"),
		]);
		expect(AudioStub.instances).toHaveLength(1);
		expect(audio.pause).not.toHaveBeenCalled();
		expect(audio.play).toHaveBeenCalledTimes(1);
		expect(preview.activeResourceUid).toBe("track");
		expect(preview.playing).toBe(true);
	});

	it("disposes switching and unmount once and ignores late failures from a retired resume", async () => {
		await renderFn();
		const first = await playFn();
		await act(async () => preview.togglePlaybackFn("track"));
		let rejectPlayFn!: (cause: Error) => void;
		first.playResult = new Promise<void>((_resolveFn, rejectFn) => {
			rejectPlayFn = rejectFn;
		});
		await act(async () => preview.togglePlaybackFn("track"));
		const second = await playFn("other");
		expect(first.pause).toHaveBeenCalledTimes(2);
		expect(first.removeAttribute).toHaveBeenCalledExactlyOnceWith("src");
		expect(first.load).toHaveBeenCalledTimes(1);
		await act(async () => {
			rejectPlayFn(new Error("Retired preview failed"));
		});
		expect(preview.playing).toBe(true);
		expect(preview.playbackError).toBeUndefined();
		await act(async () => root?.unmount());
		root = undefined;
		expectDisposedFn(second);
		expect(first.load).toHaveBeenCalledTimes(1);
	});
});
