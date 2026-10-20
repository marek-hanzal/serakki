import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorFormNavigation } from "~/authoring-shell/ui/useEditorFormNavigation";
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

	const router = useRouter();
	const { projectId } = useEditorProject();
	const navigation = useEditorFormNavigation({
		projectId,
		identity: `template:${template?.uid ?? "new"}:${section}`,
	});
	const onSavedFn = useCallback(
		(templateUid: string) =>
			navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./templates/$templateUid/detail/$sectionId",
					params: {
						projectId,
						templateUid,
						sectionId: section,
					},
				}),
				true,
			),
		[
			studioEntry,
			router,
			navigation,
			projectId,
			section,
		],
	);
	const discardFn = useCallback(
		async (missing: boolean) => {
			if (template === undefined || missing) {
				await navigation.discardFn(
					router.buildLocation({
						from: studioEntry,
						to: "./templates",
						params: {
							projectId,
						},
					}),
				);
			} else {
				await navigation.discardFn(
					router.buildLocation({
						from: studioEntry,
						to: "./templates/$templateUid/detail/$sectionId",
						params: {
							projectId,
							templateUid: template.uid,
							sectionId: section,
						},
					}),
				);
			}
		},
		[
			studioEntry,
			router,
			navigation,
			projectId,
			section,
			template,
		],
	);
	return {
		onSavedFn,
		discardFn,
	};
};
