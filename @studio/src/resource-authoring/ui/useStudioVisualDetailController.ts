import type { z } from "zod";
import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { resolvePath, useRouter, useRouterState } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, type RefObject } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { StudioArtworkDetailSections } from "~studio/artwork-authoring/type/StudioArtworkDetailSections";
import { StudioImageDetailSections } from "~studio/image-authoring/type/StudioImageDetailSections";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

export namespace useStudioVisualDetailController {
	export interface Props {
		readonly filter: ArtworkCatalogFilterSchema.Type | ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resourceUid: number;
		readonly type: "artwork" | "image";
	}

	export interface Output {
		readonly projectId: string;
		readonly resource: z.infer<typeof ResourceProjectionSchema> | undefined;
		readonly canEdit: boolean;
		readonly editActionRef: RefObject<HTMLAnchorElement | null>;
		readonly sections: ReadonlyArray<
			StudioArtworkDetailSections.Section | StudioImageDetailSections.Section
		>;
	}
}

/** Owns the routed visual lifetime; a retained Notes shell never grants canonical write admission. */
export const useStudioVisualDetailController = ({
	filter,
	query,
	resourceUid,
	type,
}: useStudioVisualDetailController.Props): useStudioVisualDetailController.Output => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const router = useRouter();
	const editActionRef = useStudioEditShortcut();
	const canonicalResource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const retainedResource = useStudioRetainedSource(
		JSON.stringify([
			project.projectId,
			type,
			resourceUid,
		]),
		canonicalResource,
	);
	const notesActive = useRouterState({
		select: (state) =>
			state.matches.at(-1)?.fullPath ===
			(type === "artwork"
				? resolvePath(studioEntry, "./artwork/$resourceUid/detail/notes", "preserve")
				: resolvePath(studioEntry, "./images/$resourceUid/detail/notes", "preserve")),
	});
	// Retain the Notes shell, while its controller blocks writes to a deleted scope.
	const resource = canonicalResource ?? (notesActive ? retainedResource : undefined);
	const sections: ReadonlyArray<
		StudioArtworkDetailSections.Section | StudioImageDetailSections.Section
	> = type === "artwork" ? StudioArtworkDetailSections : StudioImageDetailSections;
	const navigation = useStudioShellNavigation();
	const admitted = canonicalResource !== undefined && navigation.enabled;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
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
	const ownsRouteFn = () => {
		if (!owner.active || !admitted || !navigation.canNavigateFn()) return false;
		const fullPath = resolvePath(
			studioEntry,
			type === "artwork" ? "./artwork/$resourceUid/detail" : "./images/$resourceUid/detail",
			"preserve",
		);
		// Pending navigation can replace the identity or search before React retires this owner.
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.fullPath === fullPath &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId &&
					"resourceUid" in match.params &&
					match.params.resourceUid === resourceUid &&
					(match.search.filter ?? "all") === filter &&
					(match.search.query ?? "") === query,
			);
	};
	useSectionShortcuts<StudioArtworkDetailSections.Section | StudioImageDetailSections.Section>({
		enabled: admitted,
		options: sections,
		onSelectFn: (section) => {
			if (!ownsRouteFn()) return;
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
