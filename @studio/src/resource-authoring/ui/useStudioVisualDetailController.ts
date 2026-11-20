import type { z } from "zod";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { useRouter } from "@tanstack/react-router";
import type { RefObject } from "react";
import { P } from "ts-pattern";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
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

/** Owns the section shortcuts of one routed visual visit for the canonical resource. */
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
	useSectionShortcuts<StudioArtworkDetailSections.Section | StudioImageDetailSections.Section>({
		enabled: resource !== undefined,
		options: sections,
		route: {
			path:
				type === "artwork"
					? "./artwork/$resourceUid/detail"
					: "./images/$resourceUid/detail",
			params: {
				projectId: project.projectId,
				resourceUid,
			},
			// A missing search value reads as its route default.
			search: {
				filter: filter === "all" ? P.optional(P.union("all", null)) : filter,
				query: query === "" ? P.optional(P.union("", null)) : query,
			},
		},
		onSelectFn: (section) =>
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
			}),
	});
	return {
		projectId: project.projectId,
		resource,
		editActionRef,
		sections,
	};
};
