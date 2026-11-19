import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

import { act, useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import { AudioStub } from "./AudioStub";
import { useStudioAudioPreview } from "~studio/audio-authoring/ui/useStudioAudioPreview";
import { ProjectResourceUrlProvider } from "~studio/authoring-session/ui/ProjectResourceUrlProvider";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readProjectResourceUrlFn } from "~studio/project-resource/fn/readProjectResourceUrlFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
const Uids = {
	track: 6011,
	other: 6013,
};

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

let root: Root | undefined;
export let registry: AtomRegistry.AtomRegistry;
export let loaded: ProjectPayloadSchema.Type;
export let preview: useStudioAudioPreview.Output;
const mediaUrls = new Map<string, MediaUrl>();
const mediaKeyFn = (resourceUid: number, version: string) =>
	JSON.stringify([
		resourceUid,
		version,
	]);
export const setMediaUrlFn = (resourceUid: number, url: MediaUrl, version = "1") => {
	mediaUrls.set(mediaKeyFn(resourceUid, version), url);
};
export const resourceFn = (
	entry: Pick<z.infer<typeof ResourceProjectionSchema>, "uid" | "title">,
	version = "1",
	type: "music" | "sfx" = "music",
): z.infer<typeof ResourceProjectionSchema> => ({
	uid: entry.uid,
	version,
	type,
	title: entry.title,
	size: 100,
});
export const urlFn = (resourceUid: number, version = "1") =>
	readProjectResourceUrlFn({
		apiBaseUrl: "http://localhost/api",
		projectId: "preview-project",
		resourceUid,
		version,
	});
const Probe = ({ type }: { type: "music" | "sfx" }) => {
	const { resources } = useStudioProject();
	const resourceUids = useMemo(
		() =>
			resources.filter((resource) => resource.type === type).map((resource) => resource.uid),
		[
			resources,
			type,
		],
	);
	preview = useStudioAudioPreview({
		resourceUids,
		type,
	});
	return null;
};
export const renderFn = async (type: "music" | "sfx" = "music") =>
	act(async () =>
		root?.render(
			<RegistryContext.Provider value={registry}>
				<StudioProjectProvider loaded={loaded}>
					<ProjectResourceUrlProvider>
						<Probe type={type} />
					</ProjectResourceUrlProvider>
				</StudioProjectProvider>
			</RegistryContext.Provider>,
		),
	);
export const publishResourcesFn = (resources: ProjectPayloadSchema.Type["resources"]) =>
	act(async () =>
		registry.set(StudioProjectAtom(loaded.projectId), {
			project: {
				...loaded,
				resources,
			},
		}),
	);
export const playFn = async (uid = Uids.track) => {
	await act(async () => preview.togglePlaybackFn(uid));
	return AudioStub.instances.at(-1)!;
};
beforeAll(() => {
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effect(
				ProjectResourceUrls,
				Effect.gen(function* () {
					const local = yield* createHttpProjectResourceUrlsFx({
						baseUrl: "http://localhost/api",
					});
					return {
						openSessionFx: (projectId) =>
							local.openSessionFx(projectId).pipe(
								Effect.map((session) => ({
									readUrlFn: (identity: ProjectResourceUrls.Identity) =>
										mediaUrls.get(
											mediaKeyFn(identity.resourceUid, identity.version),
										) ?? session.readUrlFn(identity),
								})),
							),
					} satisfies ProjectResourceUrls;
				}),
			),
		),
	);
});
afterAll(() => RendererRuntime.dispose());

beforeEach(() => {
	mediaUrls.clear();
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
		config: prepareGameConfigFn(studioTestConfig),
		resources: [
			resourceFn({
				uid: Uids.track,
				title: "track",
			}),
			resourceFn({
				uid: Uids.other,
				title: "other",
			}),
		],
	};
	AudioStub.instances = [];
	AudioStub.initialPlayResult = undefined;
	AudioStub.initialDuration = 10;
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

export const setInitialResourcesFn = (resources: ProjectPayloadSchema.Type["resources"]) => {
	loaded = {
		...loaded,
		resources,
	};
};
export const unmountFn = async () => {
	await act(async () => root?.unmount());
	root = undefined;
};
