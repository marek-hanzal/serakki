import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { resolvePath, useNavigate, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { isMatching } from "ts-pattern";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import type { SectionDescriptor } from "~studio/item-authoring/type/SectionDescriptor";

export namespace useItemSectionShortcuts {
	export interface Props {
		readonly enabled: boolean;
		readonly destination?: "detail" | "form";
		readonly search?: {
			readonly defaultTitle?: string;
			readonly create?: boolean;
			readonly resourceUid?: number;
		};
		readonly itemUid: number;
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
	const navigation = useStudioShellNavigation();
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
			const fullPath = resolvePath(
				studioEntry,
				destination === "detail" ? "./items/$itemUid/detail" : "./items/$itemUid/form",
				"preserve",
			);
			// A waiting target can retire this Item or form seed before React commits its replacement.
			if (
				!router.matchRoutes(router.state.location).some(
					(match) =>
						isMatching(
							{
								fullPath,
								params: {
									projectId,
									itemUid,
								},
							},
							match,
						) &&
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
						? "./items/$itemUid/detail/$sectionId"
						: "./items/$itemUid/form/$sectionId",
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
