import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import type { ProjectFormDestination } from "~/project-authoring/fn/readProjectFormDestinationForPathFn";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSections";

export namespace useProjectFormNavigation {
	export interface Props {
		readonly projectId: string;
		readonly sectionId: ProjectSectionId;
	}

	export interface Output {
		readonly onInvalidDestinationFn: (destination: ProjectFormDestination) => Promise<void>;
		readonly onSavedFn: () => void;
		readonly discardFn: () => Promise<void>;
	}
}

/** Keeps validation, save and confirmed discard destinations within this Project form. */
export const useProjectFormNavigation = ({
	projectId,
	sectionId,
}: useProjectFormNavigation.Props): useProjectFormNavigation.Output => {
	const studioEntry = useStudioEntry();

	const navigateFn = useNavigate();
	const unsavedChanges = useEditorUnsavedChangesOwner();
	const onInvalidDestinationFn = useCallback(
		({ avatar, sectionId: nextSectionId }: ProjectFormDestination) =>
			navigateFn({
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
		[
			studioEntry,
			navigateFn,
			projectId,
		],
	);
	const onSavedFn = useCallback(() => {
		void navigateFn({
			from: studioEntry,
			to: "./project/detail/$sectionId",
			params: {
				projectId,
				sectionId,
			},
			replace: true,
		}).catch(() => undefined);
	}, [
		studioEntry,
		navigateFn,
		projectId,
		sectionId,
	]);
	const discardFn = useCallback(async () => {
		if (!(await unsavedChanges.requestLeaveFn())) return;
		await navigateFn({
			from: studioEntry,
			to: "./project/detail/$sectionId",
			params: {
				projectId,
				sectionId,
			},
			replace: true,
		});
	}, [
		studioEntry,
		navigateFn,
		projectId,
		sectionId,
		unsavedChanges,
	]);
	return {
		onInvalidDestinationFn,
		onSavedFn,
		discardFn,
	};
};
