import { useSearch } from "@tanstack/react-router";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { match } from "ts-pattern";
import { ItemHeaderTitle } from "~studio/item-authoring/ui/ItemHeaderTitle";
import { Pencil } from "lucide-react";
import type { PropsWithChildren } from "react";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { PrimaryButtonLink } from "~studio/ui/ui/PrimaryButtonLink";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { ItemSectionIcons } from "~studio/item-authoring/constant/ItemSectionIcons";

import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import { SectionNavigation } from "~studio/item-authoring/ui/SectionNavigation";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";
import { useItemByUid } from "~studio/item-authoring/ui/useItemByUid";
import { ItemSectionHelp } from "~studio/item-authoring/ui/ItemSectionHelp";
import { useItemSectionShortcuts } from "~studio/item-authoring/ui/useItemSectionShortcuts";

const showSectionHeadingFn = (sectionId: SectionId) => {
	return match(sectionId)
		.with("delete", () => {
			return false;
		})
		.otherwise(() => {
			return true;
		});
};

/** Owns the stable item-detail header while routed sections replace only its body. */
export const Detail = ({
	children,
	sectionId,
	uid,
}: PropsWithChildren<{
	readonly sectionId: SectionId;
	readonly uid: number;
}>) => {
	const studioEntry = useStudioEntry();
	const search = useSearch({
		strict: false,
	});

	const project = useStudioProject();

	const editActionRef = useStudioEditShortcut();
	const canonicalItem = useItemByUid(uid);
	const retainedItem = useStudioRetainedSource(
		JSON.stringify([
			project.projectId,
			"item",
			uid,
		]),
		canonicalItem,
	);
	// The Notes body owns its draft even after its scope disappears.
	const item = canonicalItem ?? (sectionId === "notes" ? retainedItem : undefined);
	const sections = readSectionsFn();
	useItemSectionShortcuts({
		enabled: canonicalItem !== undefined,
		itemUid: item?.uid ?? uid,
		projectId: project.projectId,
		sections,
	});
	if (item === undefined) return <NotFound uid={uid} />;
	const params = {
		projectId: project.projectId,
		itemUid: item.uid,
	};
	const editableSectionId = match(sectionId)
		.returnType<SectionId>()
		.with("conditions", (id) => (search.conditionUid === undefined ? "identity" : id))
		.otherwise((id) =>
			readSectionsFn("form").some((section) => section.id === id) ? id : "identity",
		);
	const help = ItemSectionHelp[sectionId];
	const section = sections.find((candidate) => candidate.id === sectionId);
	const sectionTitle = match(sectionId)
		.with("identity", () => "Item detail")
		.with("delete", () => "Delete item")
		.otherwise(() => section?.label ?? "Item detail");
	const sectionHeading = !showSectionHeadingFn(sectionId) ? null : (
		<StudioFormSectionDivider
			title={sectionTitle}
			icon={ItemSectionIcons[sectionId]}
		/>
	);
	return (
		<StudioSectionPage
			contentClassName={
				sectionId === "notes" || sectionId === "delete" ? undefined : "mx-auto w-3/4"
			}
			contentMode={
				sectionId === "notes" || sectionId === "artwork" || sectionId === "delete"
					? "viewport"
					: "scroll"
			}
			fillContent={sectionId === "connections"}
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to="./items/list"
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
							from={studioEntry}
							ref={editActionRef}
							disabled={canonicalItem === undefined}
							to="./items/$itemUid/form/$sectionId"
							search={{
								ruleSetUid: search.ruleSetUid,
								conditionUid: search.conditionUid,
								counterUid: search.counterUid,
								intervalUid: search.intervalUid,
								productionUid: search.productionUid,
								interaction: search.interaction,
							}}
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
						destination="detail"
						itemUid={item.uid}
						projectId={project.projectId}
						sections={sections}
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
				.with("notes", () => (
					<div
						className="grid h-full min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-[var(--ak-viewport-gap)] px-6 pt-6"
						data-ui="StudioItemDetailPageContent"
					>
						{sectionHeading}
						{children}
					</div>
				))
				.with("connections", () => (
					<div
						className="grid min-h-0 min-w-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-[var(--ak-viewport-gap)]"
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
