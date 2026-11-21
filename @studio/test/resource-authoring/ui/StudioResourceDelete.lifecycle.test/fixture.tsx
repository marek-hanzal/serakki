import { createFixtureFn } from "../StudioVisualCatalog.shortcuts.test/fixture";
import { useParams } from "@tanstack/react-router";
import { act } from "react";
import { vi } from "vitest";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { useStudioResourceDeleteController } from "~studio/resource-authoring/ui/useStudioResourceDeleteController";
import { useStudioArtworkDeleteController } from "~studio/artwork-authoring/ui/useStudioArtworkDeleteController";
import { useStudioImageDeleteController } from "~studio/image-authoring/ui/useStudioImageDeleteController";
import { useStudioAudioResourceDeleteController } from "~studio/audio-authoring/ui/useStudioAudioResourceDeleteController";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

let current: useStudioResourceDeleteController.Output | undefined;
export const readFn = () => {
	if (!current) throw Error("Missing delete controller.");
	return current;
};
const useResourceUid = () => {
	const { resourceUid } = useParams({
		strict: false,
	});
	if (!resourceUid) throw Error("Missing resource UID.");
	return resourceUid;
};
const Artwork = () => {
	current = useStudioArtworkDeleteController({
		resourceUid: useResourceUid(),
		filter: "unused",
		query: "needle",
	});
	return null;
};
const Image = () => {
	current = useStudioImageDeleteController({
		resourceUid: useResourceUid(),
		filter: "unused",
		query: "needle",
	});
	return null;
};
const Music = () => {
	current = useStudioAudioResourceDeleteController({
		resourceUid: useResourceUid(),
		type: "music",
	});
	return null;
};
const Sfx = () => {
	current = useStudioAudioResourceDeleteController({
		resourceUid: useResourceUid(),
		type: "sfx",
	});
	return null;
};
export const pathFn = (
	type: Exclude<ResourceTypeSchema.Type, "material">,
	projectId = "visual-a",
	uid = Uids.first,
) =>
	type === "artwork" || type === "image"
		? `/studio/${projectId}/${type === "image" ? "images" : type}/${uid}/detail/delete`
		: `/studio/${projectId}/audio/${type}/${uid}/delete`;
export const projectFn = (id = "visual-a") => {
	const project = RendererAtomRegistry.get(StudioProjectAtom(id));
	if (!project) throw Error("Missing project.");
	return project;
};
export const mountFn = async (
	type: Exclude<ResourceTypeSchema.Type, "material"> = "image",
	projectLoaderFn?: (projectId: string) => Promise<void> | undefined,
) => {
	const View = {
		artwork: Artwork,
		image: Image,
		music: Music,
		sfx: Sfx,
	}[type];
	const f = await createFixtureFn({
		family: type === "image" ? "images" : type,
		initialPath: pathFn(type),
		deleteViewFn: () => <View />,
		projectLoaderFn,
	});
	await act(async () => {
		for (const id of [
			"visual-a",
			"visual-b",
		]) {
			const p = projectFn(id);
			RendererAtomRegistry.set(StudioProjectAtom(id), {
				replacement: {
					...p,
					resources: [
						...p.resources,
						...[
							{
								uid: Uids.first,
								title: "first",
							},
							{
								uid: Uids.second,
								title: "second",
							},
						].map(({ uid, title }) => ({
							uid,
							title,
							type,
							size: 1,
							version: "1",
						})),
					],
				},
			});
		}
	});
	const payloadFn = (id: string) => {
		const p = projectFn(id);
		return {
			...readProjectDescriptorFn(p),
			config: p.config,
			resources: p.resources,
			revision: p.revision,
		};
	};
	f.refreshProjectFn.mockImplementation(async () => ({
		type: "success",
		value: serializeProjectFn(payloadFn("visual-a")),
	}));
	const deleteResourcesFn = vi.fn(
		async (request: {
			readonly projectId: string;
			readonly resourceUids: readonly number[];
			readonly expectedRevision: number;
		}) => {
			const p = payloadFn(request.projectId);
			return {
				type: "success" as const,
				value: serializeProjectFn({
					...p,
					revision: request.expectedRevision + 1,
					resources: p.resources.filter(({ uid }) => !request.resourceUids.includes(uid)),
				}),
			};
		},
	);
	const bridge: unknown = Reflect.get(globalThis, "serakkiStudio");
	if (typeof bridge !== "object" || bridge === null) throw Error("Missing native bridge.");
	const studio: unknown = Reflect.get(bridge, "studio");
	if (typeof studio !== "object" || studio === null) throw Error("Missing native Studio.");
	Object.assign(studio, {
		deleteResourcesFn,
	});
	return {
		...f,
		deleteResourcesFn,
		closeFn: async () => {
			await f.closeFn();
			current = undefined;
		},
	};
};

const Uids = {
	second: 8003,
	first: 6033,
};
