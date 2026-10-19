import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useEditorFormNavigation } from "~/authoring-shell/ui/useEditorFormNavigation";
import type { ProjectFormDestination } from "~/project-authoring/fn/readProjectFormDestinationForPathFn";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSections";

export namespace useProjectFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly sectionId: ProjectSectionId;
	}
	export interface Output {
		readonly canActFn: () => boolean;
		readonly onInvalidDestinationFn: (destination: ProjectFormDestination) => Promise<void>;
		readonly onSavedFn: () => Promise<void>;
		readonly discardFn: () => Promise<void>;
	}
}
/** Projects Project-specific targets into the form's guarded routed lifetime. */
export const useProjectFormNavigation = ({
	projectId,
	sectionId,
}: useProjectFormNavigation.Props): useProjectFormNavigation.Output => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const navigation = useEditorFormNavigation({
		projectId,
		identity: `project:${sectionId}`,
	});
	const onInvalidDestinationFn = useCallback(
		({ avatar, sectionId: nextSectionId }: ProjectFormDestination) =>
			navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./project/form/$sectionId",
					params: {
						projectId,
						sectionId: nextSectionId,
					},
					search:
						avatar === undefined
							? {}
							: {
									avatar,
								},
				}),
			),
		[
			navigation.navigateFn,
			router,
			studioEntry,
			projectId,
		],
	);
	const onSavedFn = useCallback(
		() =>
			navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./project/detail/$sectionId",
					params: {
						projectId,
						sectionId,
					},
				}),
				true,
			),
		[
			navigation.navigateFn,
			router,
			studioEntry,
			projectId,
			sectionId,
		],
	);
	const discardFn = useCallback(
		() =>
			navigation.discardFn(
				router.buildLocation({
					from: studioEntry,
					to: "./project/detail/$sectionId",
					params: {
						projectId,
						sectionId,
					},
				}),
			),
		[
			navigation.discardFn,
			router,
			studioEntry,
			projectId,
			sectionId,
		],
	);
	return {
		canActFn: navigation.canActFn,
		onInvalidDestinationFn,
		onSavedFn,
		discardFn,
	};
};
