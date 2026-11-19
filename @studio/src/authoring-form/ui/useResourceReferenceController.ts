import type { z } from "zod";
import { useCallback, useMemo } from "react";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~studio/authoring-session/ui/useStudioProjectSearch";

export namespace useResourceReferenceController {
	export interface Props {
		readonly value: number;
		readonly resourceType?: ResourceTypeSchema.Type;
		readonly includeResourceFn?: (
			resource: z.infer<typeof ResourceProjectionSchema>,
		) => boolean;
	}
	export interface Output {
		readonly options: ReadonlyArray<StudioSearchOption<number>>;
		readonly searchFn: ((query: string) => ReadonlyArray<number>) | undefined;
		readonly displaySelectedLabel: boolean;
	}
}

/** The catalog and search capability project the current publication; the caller owns the selected UID. */
export const useResourceReferenceController = ({
	value,
	resourceType,
	includeResourceFn,
}: useResourceReferenceController.Props): useResourceReferenceController.Output => {
	const project = useStudioProject();
	const search = useStudioProjectSearch();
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
						meta: String(resource.uid),
						terms: [
							resource.uid,
							label,
						],
					} satisfies StudioSearchOption;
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
