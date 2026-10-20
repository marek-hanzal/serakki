import { useCallback, useMemo } from "react";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { EditorSearchOption } from "~/editor-control/type/EditorSearchOption";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorProjectSearch } from "~/authoring-session/ui/useEditorProjectSearch";

export namespace useResourceReferenceController {
	export interface Props {
		readonly value: string;
		readonly resourceType?: ResourceTypeSchema.Type;
		readonly includeResourceFn?: (resource: ProjectResourceSchema.Type) => boolean;
	}
	export interface Output {
		readonly options: ReadonlyArray<EditorSearchOption>;
		readonly searchFn: ((query: string) => ReadonlyArray<string>) | undefined;
		readonly displaySelectedLabel: boolean;
	}
}

/** The catalog and search capability project the current publication; the caller owns the selected UID. */
export const useResourceReferenceController = ({
	value,
	resourceType,
	includeResourceFn,
}: useResourceReferenceController.Props): useResourceReferenceController.Output => {
	const project = useEditorProject();
	const search = useEditorProjectSearch();
	const searchFn = useCallback(
		(query: string) =>
			resourceType === undefined
				? []
				: search.searchResourcesFn(resourceType, query).map(({ uid }) => uid),
		[
			search,
			resourceType,
		],
	);
	const options = useMemo(
		() =>
			project.resources
				.filter(
					(resource) =>
						(resourceType === undefined || resource.type === resourceType) &&
						(includeResourceFn?.(resource) ?? true),
				)
				.map((resource) => {
					const label = resource.title;
					return {
						id: resource.uid,
						label,
						meta: resource.uid,
						terms: [
							resource.uid,
							label,
						],
					} satisfies EditorSearchOption;
				}),
		[
			project.resources,
			includeResourceFn,
			resourceType,
		],
	);
	return {
		options,
		searchFn: resourceType === undefined ? undefined : searchFn,
		displaySelectedLabel: project.resources.some(
			(resource) => resource.uid === value && resource.title !== undefined,
		),
	};
};
