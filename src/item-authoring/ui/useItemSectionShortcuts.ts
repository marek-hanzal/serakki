import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";
import { resolvePath, useNavigate, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { useEditorShellNavigation } from "~/authoring-shell/ui/useEditorShellNavigation";
import type { SectionDescriptor } from "~/item-authoring/type/SectionDescriptor";

export namespace useItemSectionShortcuts {
	export interface Props {
		readonly enabled: boolean;
		readonly destination?: "detail" | "form";
		readonly search?: {
			readonly defaultTitle?: string;
			readonly create?: boolean;
			readonly resourceUid?: string;
		};
		readonly itemUid: string;
		readonly projectId: string;
		readonly sections: ReadonlyArray<SectionDescriptor>;
	}
}

/** Owns Item section routing in detail and the retained form session; Edit keeps E. */
export const useItemSectionShortcuts = ({
	enabled,
	destination = "detail",
	search,
	itemUid,
	projectId,
	sections,
}: useItemSectionShortcuts.Props) => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const navigation = useEditorShellNavigation();
	const admitted = enabled && navigation.enabled;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			projectId,
			itemUid,
			destination,
			search?.defaultTitle,
			search?.create,
			search?.resourceUid,
			admitted,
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
		enabled: admitted,
		options: sections,
		onSelectFn: (section) => {
			if (!owner.active || !admitted || !navigation.canNavigateFn()) return;
			const routeId = resolvePath(
				studioEntry,
				destination === "detail"
					? "./editor/items/$itemUid/detail"
					: "./editor/items/$itemUid/form",
				"preserve",
			);
			// A waiting target can retire this Item or form seed before React commits its replacement.
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							match.routeId === routeId &&
							"projectId" in match.params &&
							match.params.projectId === projectId &&
							"itemUid" in match.params &&
							match.params.itemUid === itemUid &&
							(destination !== "form" ||
								(match.search.defaultTitle === search?.defaultTitle &&
									match.search.create === search?.create &&
									match.search.resourceUid === search?.resourceUid)),
					)
			)
				return;
			void navigateFn({
				from: studioEntry,
				to:
					destination === "detail"
						? "./editor/items/$itemUid/detail/$sectionId"
						: "./editor/items/$itemUid/form/$sectionId",
				params: {
					itemUid,
					projectId,
					sectionId: section.id,
				},
				search,
			});
		},
	});
};
