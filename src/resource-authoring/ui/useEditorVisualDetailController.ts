import { resolvePath, useRouter, useRouterState } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, type RefObject } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";
import { useEditorShellNavigation } from "~/authoring-shell/ui/useEditorShellNavigation";
import { useEditorEditShortcut } from "~/authoring-shell/ui/useEditorEditShortcut";
import { EditorArtworkDetailSections } from "~/artwork-authoring/type/EditorArtworkDetailSections";
import { EditorImageDetailSections } from "~/image-authoring/type/EditorImageDetailSections";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

export namespace useEditorVisualDetailController {
	export interface Props {
		readonly filter: "all" | "unused" | "with-note";
		readonly query: string;
		readonly resourceUid: string;
		readonly type: "artwork" | "image";
	}

	export interface Output {
		readonly projectId: string;
		readonly resource: ProjectResourceSchema.Type | undefined;
		readonly canEdit: boolean;
		readonly editActionRef: RefObject<HTMLAnchorElement | null>;
		readonly sections: ReadonlyArray<
			EditorArtworkDetailSections.Section | EditorImageDetailSections.Section
		>;
	}
}

/** Owns the routed visual lifetime; a retained Notes shell never grants canonical write admission. */
export const useEditorVisualDetailController = ({
	filter,
	query,
	resourceUid,
	type,
}: useEditorVisualDetailController.Props): useEditorVisualDetailController.Output => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const router = useRouter();
	const editActionRef = useEditorEditShortcut();
	const canonicalResource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const retainedResource = useEditorRetainedSource(
		JSON.stringify([
			project.projectId,
			type,
			resourceUid,
		]),
		canonicalResource,
	);
	const notesActive = useRouterState({
		select: (state) =>
			state.matches.at(-1)?.routeId ===
			(type === "artwork"
				? resolvePath(studioEntry, "./artwork/$resourceUid/detail/notes", "preserve")
				: resolvePath(studioEntry, "./images/$resourceUid/detail/notes", "preserve")),
	});
	// Retain the Notes shell, while its controller blocks writes to a deleted scope.
	const resource = canonicalResource ?? (notesActive ? retainedResource : undefined);
	const sections: ReadonlyArray<
		EditorArtworkDetailSections.Section | EditorImageDetailSections.Section
	> = type === "artwork" ? EditorArtworkDetailSections : EditorImageDetailSections;
	const navigation = useEditorShellNavigation();
	const admitted = canonicalResource !== undefined && navigation.enabled;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project.projectId,
			type,
			resourceUid,
			filter,
			query,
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
	useSectionShortcuts<EditorArtworkDetailSections.Section | EditorImageDetailSections.Section>({
		enabled: admitted,
		options: sections,
		onSelectFn: (section) => {
			if (!owner.active || !admitted || !navigation.canNavigateFn()) return;
			const routeId = resolvePath(
				studioEntry,
				type === "artwork"
					? "./artwork/$resourceUid/detail"
					: "./images/$resourceUid/detail",
				"preserve",
			);
			// A waiting target can replace the resource or preserved search before React retires this owner.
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
							(match.search.filter ?? "all") === filter &&
							(match.search.query ?? "") === query,
					)
			)
				return;
			void router.navigate({
				from: studioEntry,
				to: section.to,
				params: {
					projectId: project.projectId,
					resourceUid,
				},
				search: {
					filter,
					query,
				},
			});
		},
	});
	return {
		projectId: project.projectId,
		resource,
		canEdit: canonicalResource !== undefined,
		editActionRef,
		sections,
	};
};
