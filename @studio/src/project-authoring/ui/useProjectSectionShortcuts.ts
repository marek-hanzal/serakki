import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { resolvePath, useNavigate, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";

import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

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
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			projectId,
			destination,
			navigation.enabled,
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

	const navigateFn = useNavigate();
	useSectionShortcuts({
		enabled: navigation.enabled,
		options: ProjectSections,
		onSelectFn: (section) => {
			if (!owner.active || !navigation.enabled || !navigation.canNavigateFn()) return;
			const fullPath = resolvePath(
				studioEntry,
				destination === "detail" ? "./project/detail" : "./project/form",
				"preserve",
			);
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							match.fullPath === fullPath &&
							"projectId" in match.params &&
							match.params.projectId === projectId,
					)
			)
				return;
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
			});
		},
	});
};
