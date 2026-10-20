import { resolvePath, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, type RefObject } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";
import { useEditorShellNavigation } from "~/authoring-shell/ui/useEditorShellNavigation";
import { useEditorEditShortcut } from "~/authoring-shell/ui/useEditorEditShortcut";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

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

export namespace useEditorAudioResourceDetailController {
	export interface Props {
		readonly resourceUid: string;
		readonly type: "music" | "sfx";
		readonly section: "view" | "edit" | "delete";
	}
	export interface Output {
		readonly projectId: string;
		readonly resource: ProjectResourceSchema.Type | undefined;
		readonly retainedResource: ProjectResourceSchema.Type | undefined;
		readonly editActionRef: RefObject<HTMLAnchorElement | null>;
		readonly to: "./music/$resourceUid/$sectionId" | "./sfx/$resourceUid/$sectionId";
		readonly sections: typeof AudioDetailSections;
	}
}

/** Owns routed audio navigation; retained edit input never admits actions against deleted source. */
export const useEditorAudioResourceDetailController = ({
	resourceUid,
	type,
	section,
}: useEditorAudioResourceDetailController.Props): useEditorAudioResourceDetailController.Output => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const resource = project.resources.find(
		(candidate) => candidate.uid === resourceUid && candidate.type === type,
	);
	const retainedResource = useEditorRetainedSource(
		`${project.projectId}:${type}:${resourceUid}`,
		resource,
	);
	const editActionRef = useEditorEditShortcut();
	const to =
		type === "music" ? "./music/$resourceUid/$sectionId" : "./sfx/$resourceUid/$sectionId";
	const router = useRouter();
	const navigation = useEditorShellNavigation();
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
			const routeId = resolvePath(studioEntry, to, "preserve");
			// Edit shares this route ID; its waiting target must retire View/Delete shortcuts before mount.
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							match.routeId === routeId &&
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
