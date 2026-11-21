import type { z } from "zod";
import { useRouter } from "@tanstack/react-router";
import type { RefObject } from "react";
import { P } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { StudioAudioResourceSection } from "~studio/audio-authoring/type/StudioAudioResourceSection";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

const AudioDetailSections = [
	{
		id: "view",
		label: "View",
		shortcut: "v",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
	},
] as const;

export namespace useStudioAudioResourceDetailController {
	export interface Props {
		readonly resourceUid: number;
		readonly type: "music" | "sfx";
		readonly section: StudioAudioResourceSection;
	}
	export interface Output {
		readonly projectId: string;
		readonly resource: z.infer<typeof ResourceProjectionSchema> | undefined;
		readonly retainedResource: z.infer<typeof ResourceProjectionSchema> | undefined;
		readonly editActionRef: RefObject<HTMLAnchorElement | null>;
		readonly to:
			| "/studio/$projectId/music/$resourceUid/$sectionId"
			| "/studio/$projectId/sfx/$resourceUid/$sectionId";
		readonly sections: typeof AudioDetailSections;
	}
}

/** Owns routed audio navigation; retained edit input never admits actions against deleted source. */
export const useStudioAudioResourceDetailController = ({
	resourceUid,
	type,
	section,
}: useStudioAudioResourceDetailController.Props): useStudioAudioResourceDetailController.Output => {
	const project = useStudioProject();
	const resource = project.resources.find(
		(candidate) => candidate.uid === resourceUid && candidate.type === type,
	);
	const retainedResource = useStudioRetainedSource(
		`${project.projectId}:${type}:${resourceUid}`,
		resource,
	);
	const editActionRef = useStudioEditShortcut();
	const to =
		type === "music"
			? "/studio/$projectId/music/$resourceUid/$sectionId"
			: "/studio/$projectId/sfx/$resourceUid/$sectionId";
	const router = useRouter();
	useSectionShortcuts({
		enabled: resource !== undefined && section !== "edit",
		options: AudioDetailSections,
		route: {
			path: to,
			params: {
				projectId: project.projectId,
				resourceUid,
				// Edit shares this route; its waiting target must retire View/Delete shortcuts before mount.
				sectionId: P.union("view", "delete"),
			},
		},
		onSelectFn: (tab) =>
			void router.navigate({
				to,
				params: {
					projectId: project.projectId,
					resourceUid,
					sectionId: tab.id,
				},
			}),
	});
	return {
		projectId: project.projectId,
		resource,
		retainedResource,
		editActionRef,
		to,
		sections: AudioDetailSections,
	};
};
