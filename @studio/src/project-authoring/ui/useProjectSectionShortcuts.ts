import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { useNavigate } from "@tanstack/react-router";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";

export namespace useProjectSectionShortcuts {
	export interface Props {
		readonly projectId: string;
		readonly destination?: "detail" | "form";
	}
}

/** Owns Project section routing in detail and the retained form session; Edit keeps E. */
export const useProjectSectionShortcuts = ({
	projectId,
	destination = "detail",
}: useProjectSectionShortcuts.Props) => {
	const studioEntry = useStudioEntry();
	const navigateFn = useNavigate();
	useSectionShortcuts({
		options: ProjectSections,
		route: {
			path: destination === "detail" ? "./project/detail" : "./project/form",
			params: {
				projectId,
			},
		},
		onSelectFn: (section) =>
			void navigateFn({
				from: studioEntry,
				to:
					destination === "detail" || section.id === "translations"
						? "./project/detail/$sectionId"
						: "./project/form/$sectionId",
				params: {
					projectId,
					sectionId: section.id,
				},
			}),
	});
};
