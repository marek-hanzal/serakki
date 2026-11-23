import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

export namespace useProjectFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly sectionId: ProjectSectionId;
	}
	export interface Output {
		readonly canActFn: () => boolean;
		readonly onInvalidSectionFn: (sectionId: ProjectSectionId) => Promise<void>;
		readonly onSavedFn: (savedProjectId: string) => Promise<void>;
		readonly discardFn: () => Promise<void>;
	}
}
/** Projects Project-specific targets into the form's guarded routed lifetime. */
export const useProjectFormNavigation = ({
	projectId,
	sectionId,
}: useProjectFormNavigation.Props): useProjectFormNavigation.Output => {
	const router = useRouter();
	const navigation = useStudioFormNavigation({
		projectId,
		identity: `project:${sectionId}`,
	});
	const onInvalidSectionFn = useCallback(
		(nextSectionId: ProjectSectionId) =>
			navigation.navigateFn(
				router.buildLocation({
					to: "/studio/$projectId/project/form/$sectionId",
					params: {
						projectId,
						sectionId: nextSectionId,
					},
				}),
			),
		[
			navigation.navigateFn,
			router,
			projectId,
		],
	);
	const onSavedFn = useCallback(
		(savedProjectId: string) =>
			navigation.navigateFn(
				router.buildLocation({
					to: "/studio/$projectId/project/detail/$sectionId",
					params: {
						projectId: savedProjectId,
						sectionId,
					},
				}),
				true,
			),
		[
			navigation.navigateFn,
			router,
			sectionId,
		],
	);
	const discardFn = useCallback(
		() =>
			navigation.discardFn(
				router.buildLocation({
					to: "/studio/$projectId/project/detail/$sectionId",
					params: {
						projectId,
						sectionId,
					},
				}),
			),
		[
			navigation.discardFn,
			router,
			projectId,
			sectionId,
		],
	);
	return {
		canActFn: navigation.canActFn,
		onInvalidSectionFn,
		onSavedFn,
		discardFn,
	};
};
