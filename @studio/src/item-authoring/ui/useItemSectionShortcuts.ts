import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { useNavigate } from "@tanstack/react-router";
import { P } from "ts-pattern";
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
	const navigateFn = useNavigate();
	useSectionShortcuts({
		enabled,
		options: sections,
		route: {
			path: destination === "detail" ? "./items/$itemUid/detail" : "./items/$itemUid/form",
			params: {
				projectId,
				itemUid,
			},
			// A waiting target can retire this Item or form seed before React commits its replacement;
			// an absent seed value also matches a missing search key.
			search:
				destination === "form"
					? {
							defaultTitle: search?.defaultTitle ?? P.optional(undefined),
							create: search?.create ?? P.optional(undefined),
							resourceUid: search?.resourceUid ?? P.optional(undefined),
						}
					: undefined,
		},
		onSelectFn: (section) =>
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
			}),
	});
};
