import type { z } from "zod";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, type RefObject } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { StudioArtworkDetailSections } from "~studio/artwork-authoring/type/StudioArtworkDetailSections";
import { StudioImageDetailSections } from "~studio/image-authoring/type/StudioImageDetailSections";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

export namespace useStudioVisualDetailController {
	export interface Props {
		readonly filter: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resourceUid: number;
		readonly type: "artwork" | "image";
	}

	export interface Output {
		readonly projectId: string;
		readonly resource: z.infer<typeof ResourceProjectionSchema> | undefined;
		readonly editActionRef: RefObject<HTMLAnchorElement | null>;
		readonly sections: ReadonlyArray<
			StudioArtworkDetailSections.Section | StudioImageDetailSections.Section
		>;
	}
}

/** Owns the routed visual lifetime and its section shortcuts for the canonical resource. */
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
	const resource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const sections: ReadonlyArray<
		StudioArtworkDetailSections.Section | StudioImageDetailSections.Section
	> = type === "artwork" ? StudioArtworkDetailSections : StudioImageDetailSections;
	const navigation = useStudioShellNavigation();
	const admitted = resource !== undefined && navigation.enabled;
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
		editActionRef,
		sections,
	};
};
