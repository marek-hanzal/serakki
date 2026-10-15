import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";

export namespace useTemplateFormNavigation {
	export interface Props {
		readonly template?: TemplateSchema.Type;
		readonly section: "general" | "board";
	}

	export interface Output {
		readonly onSavedFn: (templateUid: string) => Promise<void>;
		readonly discardFn: (missing: boolean) => Promise<void>;
	}
}

/** Admits discard through the shared owner before choosing the retained draft's destination. */
export const useTemplateFormNavigation = ({
	template,
	section,
}: useTemplateFormNavigation.Props): useTemplateFormNavigation.Output => {
	const studioEntry = useStudioEntry();

	const navigateFn = useNavigate();
	const { projectId } = useEditorProject();
	const unsavedChanges = useEditorUnsavedChangesOwner();
	const onSavedFn = useCallback(
		(templateUid: string) =>
			navigateFn({
				from: studioEntry,
				to: "./templates/$templateUid/detail/$sectionId",
				params: {
					projectId,
					templateUid,
					sectionId: section,
				},
				replace: true,
			}),
		[
			studioEntry,
			navigateFn,
			projectId,
			section,
		],
	);
	const discardFn = useCallback(
		async (missing: boolean) => {
			if (!(await unsavedChanges.requestLeaveFn())) return;
			if (template === undefined || missing) {
				await navigateFn({
					from: studioEntry,
					to: "./templates",
					params: {
						projectId,
					},
					replace: true,
				});
			} else {
				await navigateFn({
					from: studioEntry,
					to: "./templates/$templateUid/detail/$sectionId",
					params: {
						projectId,
						templateUid: template.uid,
						sectionId: section,
					},
					replace: true,
				});
			}
		},
		[
			studioEntry,
			navigateFn,
			projectId,
			section,
			template,
			unsavedChanges,
		],
	);
	return {
		onSavedFn,
		discardFn,
	};
};
