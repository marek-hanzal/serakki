import { createFixtureFn } from "../StudioVisualCatalog.shortcuts.test/fixture";
import { useParams } from "@tanstack/react-router";
import { act } from "react";
import { vi } from "vitest";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { useStudioResourceDeleteController } from "~studio/resource-authoring/ui/useStudioResourceDeleteController";
import { StudioVisualDeleteSection } from "~studio/resource-authoring/ui/StudioVisualDeleteSection";
import { StudioAudioResourceDelete } from "~studio/audio-authoring/ui/StudioAudioResourceDelete";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

/** The production Delete sections render; their controller output is captured for assertions. */
const captured = vi.hoisted(
	(): {
		current?: useStudioResourceDeleteController.Output;
	} => ({}),
);
vi.mock(
	"~studio/resource-authoring/ui/useStudioResourceDeleteController",
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import("~studio/resource-authoring/ui/useStudioResourceDeleteController")
			>();
		return {
			useStudioResourceDeleteController: (props: useStudioResourceDeleteController.Props) => {
				captured.current = actual.useStudioResourceDeleteController(props);
				return captured.current;
			},
		};
	},
);
export const readFn = () => {
	if (!captured.current) throw Error("Missing delete controller.");
	return captured.current;
};
const useResourceUid = () => {
	const { resourceUid } = useParams({
		strict: false,
	});
	if (!resourceUid) throw Error("Missing resource UID.");
	return resourceUid;
};
const Section = ({ resourceUid, type }: useStudioResourceDeleteController.Props) => {
	const project = useStudioProject();
	if (type === "artwork" || type === "image")
		return (
			<StudioVisualDeleteSection
				resourceUid={resourceUid}
				type={type}
			/>
		);
	const resource = project.resources.find(({ uid }) => uid === resourceUid);
	if (resource === undefined) return null;
	return (
		<StudioAudioResourceDelete
			resource={resource}
			type={type}
		/>
	);
};
/** Production delete routes remount per project and resource. */
const View = ({ type }: { readonly type: Exclude<ResourceTypeSchema.Type, "material"> }) => {
	const { projectId } = useParams({
		strict: false,
	});
	const resourceUid = useResourceUid();
	return (
		<Section
			key={`${projectId}:${resourceUid}`}
			resourceUid={resourceUid}
			type={type}
		/>
	);
};
export const pathFn = (
	type: Exclude<ResourceTypeSchema.Type, "material">,
	projectId = "visual-a",
	uid = Uids.first,
) =>
	type === "artwork" || type === "image"
		? `/studio/${projectId}/visual/${type}/${uid}/detail/delete`
		: `/studio/${projectId}/audio/${type}/${uid}/delete`;
export const projectFn = (id = "visual-a") => {
	const project = RendererAtomRegistry.get(StudioProjectAtom(id));
	if (!project) throw Error("Missing project.");
	return project;
};
export const mountFn = async (type: Exclude<ResourceTypeSchema.Type, "material"> = "image") => {
	/** Visual delete visits carry the catalogue filter their deletion returns to. */
	const hrefFn = (path: string) =>
		type === "artwork" || type === "image" ? `${path}?filter=unused` : path;
	const f = await createFixtureFn({
		family: type === "image" ? "images" : type,
		initialPath: hrefFn(pathFn(type)),
		deleteViewFn: () => <View type={type} />,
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
			...p,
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
		navigateFn: (path: string) => f.navigateFn(hrefFn(path)),
		deleteResourcesFn,
		closeFn: async () => {
			await f.closeFn();
			delete captured.current;
		},
	};
};

const Uids = {
	second: 8003,
	first: 6033,
};
