import type { z } from "zod";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, type RefObject } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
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
		readonly section: "view" | "edit" | "delete";
	}
	export interface Output {
		readonly projectId: string;
		readonly resource: z.infer<typeof ResourceProjectionSchema> | undefined;
		readonly retainedResource: z.infer<typeof ResourceProjectionSchema> | undefined;
		readonly editActionRef: RefObject<HTMLAnchorElement | null>;
		readonly to: "./music/$resourceUid/$sectionId" | "./sfx/$resourceUid/$sectionId";
		readonly sections: typeof AudioDetailSections;
	}
}

/** Owns routed audio navigation; retained edit input never admits actions against deleted source. */
export const useStudioAudioResourceDetailController = ({
	resourceUid,
	type,
	section,
}: useStudioAudioResourceDetailController.Props): useStudioAudioResourceDetailController.Output => {
	const studioEntry = useStudioEntry();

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
		type === "music" ? "./music/$resourceUid/$sectionId" : "./sfx/$resourceUid/$sectionId";
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const admitted = resource !== undefined && section !== "edit" && navigation.enabled;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project.projectId,
			type,
			resourceUid,
			admitted,
			router,
			studioEntry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	useSectionShortcuts({
		enabled: admitted,
		options: AudioDetailSections,
		onSelectFn: (tab) => {
			if (!owner.active || !admitted || !navigation.canNavigateFn()) return;
			const fullPath = resolvePath(studioEntry, to, "preserve");
			// Edit shares this route ID; its waiting target must retire View/Delete shortcuts before mount.
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							match.fullPath === fullPath &&
							"projectId" in match.params &&
							match.params.projectId === project.projectId &&
							"resourceUid" in match.params &&
							match.params.resourceUid === resourceUid &&
							"sectionId" in match.params &&
							(match.params.sectionId === "view" ||
								match.params.sectionId === "delete"),
					)
			)
				return;
			void router.navigate({
				from: studioEntry,
				to,
				params: {
					projectId: project.projectId,
					resourceUid,
					sectionId: tab.id,
				},
			});
		},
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
