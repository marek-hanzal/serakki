import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { match } from "ts-pattern";
import { ItemHeaderTitle } from "~/item-authoring/ui/ItemHeaderTitle";
import { Pencil } from "lucide-react";
import type { PropsWithChildren } from "react";
import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorFormSectionDivider } from "~/editor-control/ui/EditorFormSectionDivider";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useEditorEditShortcut } from "~/authoring-shell/ui/useEditorEditShortcut";
import { NotFound } from "~/item-authoring/ui/NotFound";
import { SectionLink } from "~/item-authoring/ui/SectionLink";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";
import { useItemByUid } from "~/item-authoring/ui/useItemByUid";
import { ItemSectionHelp } from "~/item-authoring/ui/ItemSectionHelp";
import { useItemSectionShortcuts } from "~/item-authoring/ui/useItemSectionShortcuts";

const showSectionHeadingFn = (sectionId: SectionId) => {
	return match(sectionId)
		.with(
			"merges",
			"production",
			"lifetime",
			"units",
			"interval",
			"chain",
			"connections",
			"notes",
			"delete",
			() => {
				return false;
			},
		)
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
	readonly uid: string;
}>) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const translator = useTranslator();
	const editActionRef = useEditorEditShortcut();
	const canonicalItem = useItemByUid(uid);
	const retainedItem = useEditorRetainedSource(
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
	const editableSectionId = readSectionsFn("form").some((section) => section.id === sectionId)
		? sectionId
		: "identity";
	const help = ItemSectionHelp[sectionId];
	const section = sections.find((candidate) => candidate.id === sectionId);
	const sectionTitle = match(sectionId)
		.with("identity", () => translator.textFn("Item details"))
		.with("delete", () => translator.textFn("Delete item"))
		.otherwise(() => translator.textFn(section?.label ?? "Item details"));
	const sectionHeading = !showSectionHeadingFn(sectionId) ? null : (
		<EditorFormSectionDivider title={sectionTitle} />
	);
	return (
		<EditorSectionPage
			contentClassName="mx-auto w-3/4"
			contentMode={sectionId === "notes" ? "viewport" : "scroll"}
			fillContent={sectionId === "connections"}
			header={
				<EditorSectionNavigation
					leading={
						<EditorHistoryBackButton
							from={studioEntry}
							to="./editor/items/list"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<ItemHeaderTitle
							resourceUids={item.artwork.default}
							title={item.title || item.uid}
						/>
					}
					action={
						<PrimaryButtonLink
							data-action="edit item"
							from={studioEntry}
							ref={editActionRef}
							disabled={canonicalItem === undefined}
							to="./editor/items/$itemUid/form/$sectionId"
							params={{
								...params,
								sectionId: editableSectionId,
							}}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							{translator.textFn("Edit")}
						</PrimaryButtonLink>
					}
				/>
			}
			secondaryNavigation={
				<EditorSectionBar
					help={help === undefined ? undefined : <EditorPageHelp {...help} />}
				>
					{sections.map((section) => (
						<SectionLink
							destination="detail"
							itemUid={item.uid}
							key={section.id}
							projectId={project.projectId}
							section={section}
						/>
					))}
				</EditorSectionBar>
			}
		>
			{match(sectionId)
				.with("notes", () => (
					<div
						className="grid h-full min-h-0 min-w-0 grid-rows-[minmax(0,1fr)]"
						data-ui="EditorItemDetailPageContent"
					>
						{children}
					</div>
				))
				.with("connections", () => (
					<div
						className="grid min-h-0 min-w-0 flex-1 grid-rows-[minmax(0,1fr)]"
						data-ui="EditorItemDetailPageContent"
					>
						{children}
					</div>
				))
				.otherwise(() => (
					<div
						className="grid min-w-0 content-start gap-[var(--ak-viewport-gap)]"
						data-ui="EditorItemDetailPageContent"
					>
						{sectionHeading}
						{children}
					</div>
				))}
		</EditorSectionPage>
	);
};
