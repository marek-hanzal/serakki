import { useSearch } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { ItemHeaderTitle } from "~studio/item-authoring/ui/ItemHeaderTitle";
import { Pencil } from "lucide-react";
import type { PropsWithChildren } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";

import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import { SectionNavigation } from "~studio/item-authoring/ui/SectionNavigation";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { ItemSections } from "~studio/item-authoring/constant/ItemSections";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { ItemSectionHelp } from "~studio/item-authoring/ui/ItemSectionHelp";

/** Owns the stable item-detail header while routed sections replace only its body. */
export const Detail = ({
	children,
	sectionId,
	uid,
}: PropsWithChildren<{
	readonly sectionId: SectionId;
	readonly uid: number;
}>) => {
	const search = useSearch({
		strict: false,
	});

	const project = useStudioProject();

	const editActionRef = useStudioEditShortcut();
	const item = project.config.itemById.get(uid);
	if (item === undefined) return <NotFound uid={uid} />;
	const params = {
		projectId: project.projectId,
		itemUid: item.uid,
	};
	const editableSectionId =
		sectionId === "conditions" && search.conditionUid === undefined
			? "identity"
			: readSectionIdFn(sectionId, "form");
	const help = ItemSectionHelp[sectionId];
	const section = ItemSections.find(({ value }) => value === sectionId) ?? ItemSections[0];
	const sectionHeading =
		sectionId === "delete" ? null : (
			<FormSectionDivider
				title={section.title}
				icon={section.icon}
			/>
		);
	return (
		<StudioSectionPage
			contentClassName={sectionId === "delete" ? undefined : "mx-auto w-3/4"}
			contentMode={sectionId === "artwork" || sectionId === "delete" ? "viewport" : "scroll"}
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							to="/studio/$projectId/items/list"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<ItemHeaderTitle
							materialUid={item.artwork.materialUid}
							title={item.title || item.uid}
						/>
					}
					action={
						<PrimaryButtonLink
							data-action="edit item"
							ref={editActionRef}
							to="/studio/$projectId/items/$itemUid/form/$sectionId"
							search={true}
							params={{
								...params,
								sectionId: editableSectionId,
							}}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							Edit
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={
				<StudioSectionBar
					help={help === undefined ? undefined : <StudioPageHelp {...help} />}
				>
					<SectionNavigation
						mode="detail"
						itemUid={item.uid}
						sectionId={sectionId}
					/>
				</StudioSectionBar>
			}
		>
			{match(sectionId)
				.with("artwork", () => (
					<div
						className="grid h-full min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-[var(--ak-viewport-gap)] p-3"
						data-ui="StudioItemDetailPageContent"
					>
						{sectionHeading}
						{children}
					</div>
				))
				.with("delete", () => (
					<div
						className="flex h-full min-h-0 flex-col p-3"
						data-ui="StudioItemDetailPageContent"
					>
						{children}
					</div>
				))
				.otherwise(() => (
					<div
						className="grid min-w-0 content-start gap-[var(--ak-viewport-gap)]"
						data-ui="StudioItemDetailPageContent"
					>
						{sectionHeading}
						{children}
					</div>
				))}
		</StudioSectionPage>
	);
};
