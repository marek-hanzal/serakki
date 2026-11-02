import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";
import { ArrowRight, Pencil } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { ItemSectionIcons } from "~/item-authoring/constant/ItemSectionIcons";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

import type { SectionId } from "~/item-authoring/type/SectionId";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import type { ReactNode } from "react";

/** Links overview capabilities to their own detail; identity keeps its direct edit action. */
export const ItemDetailSectionHeader = ({
	itemUid,
	sectionId,
	title,
	description,
	filter,
}: {
	readonly itemUid: string;
	readonly sectionId?: SectionId;
	readonly title: string;
	readonly description?: ReactNode;
	readonly filter?: ItemConnectionFilterSchema.Type;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();

	return (
		<div data-ui="StudioItemDetailSectionHeader">
			<StudioFormSectionDivider
				title={title}
				icon={sectionId === undefined ? undefined : ItemSectionIcons[sectionId]}
				description={description}
				action={
					sectionId === undefined ? undefined : (
						<LinkButtonLink
							data-action={`${sectionId === "identity" ? "edit" : "open"} item ${itemUid} ${sectionId}`}
							from={studioEntry}
							className="inline-flex shrink-0 items-center gap-1.5 data-[ui-action=show-all]:opacity-75 data-[ui-action=show-all]:hover:opacity-100"
							{...readDataUiFn({
								dataUi: "StudioItemSectionAction",
								state: {
									action: sectionId === "identity" ? "edit" : "show-all",
								},
							})}
							to={
								sectionId === "identity"
									? "./items/$itemUid/form/$sectionId"
									: "./items/$itemUid/detail/$sectionId"
							}
							search={
								filter === undefined
									? undefined
									: {
											filter,
										}
							}
							params={{
								projectId: project.projectId,
								itemUid,
								sectionId,
							}}
						>
							{sectionId === "identity" ? <Pencil className="size-4" /> : null}
							{sectionId === "identity" ? "Edit" : "Show all"}
							{sectionId === "identity" ? null : <ArrowRight className="size-4" />}
						</LinkButtonLink>
					)
				}
			/>
		</div>
	);
};
