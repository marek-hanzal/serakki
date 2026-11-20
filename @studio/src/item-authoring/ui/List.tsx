import { OptimizeItems } from "~studio/item-authoring/ui/OptimizeItems";
import { Markdown } from "~/primitive/ui/Markdown";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";

import { ArrowDownAZ, NotebookPen, PackageOpen, Plus, SearchX } from "lucide-react";
import { useCallback, useMemo } from "react";
import { StudioVirtualCollection } from "~studio/studio-control/ui/StudioVirtualCollection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";
import { selectItemCollectionFn } from "~studio/item-authoring/fn/selectItemCollectionFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioProjectSearch } from "~studio/authoring-session/ui/useStudioProjectSearch";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { useStudioShellExit } from "~studio/authoring-shell/ui/useStudioShellExit";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { CreateItemLink } from "~studio/item-authoring/ui/CreateItemLink";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { ArtworkCardLink } from "~studio/studio-control/ui/ArtworkCardLink";
import { Status } from "~/primitive/ui/Status";
import { SearchInput } from "~/primitive/ui/SearchInput";

import { Tooltip } from "~/primitive/ui/Tooltip";

const readItemKeyFn = (item: ItemSchema.Type) => item.uid;

/** Lists the canonical saved item registry as the Studio's default workspace. */
export const List = ({
	onQueryChangeFn,
	onViewChangeFn,
	query,
	inputQuery,
	view,
	viewEnabled = true,
}: {
	readonly onQueryChangeFn: (query: string) => void;
	readonly query: string;
	readonly inputQuery?: string;
	readonly view: selectItemCollectionFn.View;
	readonly viewEnabled?: boolean;
	readonly onViewChangeFn: (view: selectItemCollectionFn.View) => void;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const search = useStudioProjectSearch();
	const exit = useStudioShellExit();

	const notes = useProjectNotes(project.projectId);
	const notedItemUids = useMemo(
		() => new Set(notes.notes.flatMap((note) => note.itemUids)),
		[
			notes.notes,
		],
	);
	const itemViewOptions = [
		{
			icon: ArrowDownAZ,
			label: "Name",
			value: "name",
			shortcut: "a",
		},
		{
			icon: NotebookPen,
			label: "With note",
			value: "with-note",
			shortcut: "w",
		},
	] as const satisfies ReadonlyArray<
		Required<StudioSectionShortcutNavigation.Option<selectItemCollectionFn.View>>
	>;

	const items = useMemo(
		() => search.searchItemsFn(query),
		[
			search,
			query,
		],
	);
	const empty = project.config.itemById.size === 0;
	const filteredItems = useMemo(
		() =>
			selectItemCollectionFn({
				items,
				notedItemUids,
				view,
			}),
		[
			items,
			notedItemUids,
			view,
		],
	);
	const renderItemFn = useCallback(
		(item: ItemSchema.Type) => (
			<ArtworkCardLink
				data-action={`open item ${item.uid}`}
				from={studioEntry}
				to="./items/$itemUid/detail/$sectionId"
				params={{
					projectId: project.projectId,
					itemUid: item.uid,
					sectionId: "identity",
				}}
				preload="intent"
				data-ui="StudioItemCard"
				data-item-uid={item.uid}
				label={item.title}
				corner={
					notedItemUids.has(item.uid) ? (
						<span title="Notes">
							<NotebookPen className="size-5 text-accent" />
						</span>
					) : undefined
				}
				artwork={
					<StudioItemThumbnail
						className="aspect-square h-auto w-66 max-w-full rounded-none border-0 bg-transparent"
						materialUid={item.artwork.materialUid}
					/>
				}
			/>
		),
		[
			studioEntry,
			project.projectId,
			notedItemUids,
		],
	);
	const newItemMenu = (
		<Tooltip
			content={`New item · ${formatForDisplay({
				key: "n",
			})}`}
			placement="bottom"
		>
			<CreateItemLink
				dataUi="StudioNewItemMenu"
				projectId={project.projectId}
				shortcut="n"
				className="h-10 min-h-10 shrink-0 gap-2 px-3 py-2 text-sm"
				variant="primary"
			>
				<Plus className="size-4" />
				New item
			</CreateItemLink>
		</Tooltip>
	);
	return (
		<StudioSectionPage
			fillContent={filteredItems.length === 0}
			header={
				<header className="flex min-w-0 flex-wrap items-center gap-2">
					<StudioHistoryBackButton
						to="."
						disabled={exit.disabled}
						onFallbackFn={exit.backFn}
					/>
					<SearchInput
						value={inputQuery ?? query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						placeholder={`Search items… (${filteredItems.length})`}
						onValueChangeFn={onQueryChangeFn}
					/>
					{empty ? null : newItemMenu}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar
					actions={<OptimizeItems project={project} />}
					help={
						<StudioPageHelp
							title="Items"
							content={
								<Markdown>
									{
										"Find Items by name or by the code shown in their details. They are listed in name order.\n\nUse **With note** to find Items with design notes attached. **New item** opens a new Item for you to edit; you can also start from Artwork to fill in its name and picture."
									}
								</Markdown>
							}
						/>
					}
				>
					<StudioSectionShortcutNavigation
						dataUi="StudioItemView"
						enabled={viewEnabled}
						onChangeFn={onViewChangeFn}
						options={itemViewOptions}
						value={view}
					/>
				</StudioSectionBar>
			}
			scrollRestorationId="studio-item-list"
		>
			<div
				className="ak-list flex flex-1 flex-col gap-2"
				data-ui="StudioItemList"
			>
				{empty ? (
					<Status
						dataUi="ItemsEmpty"
						icon={PackageOpen}
						title="No items yet"
						description="Create the first Item to start building your game."
						size="large"
						variant="flat"
						action={newItemMenu}
					/>
				) : null}
				{view === "with-note" && notes.loading ? (
					<p className="text-sm text-muted">Loading notes…</p>
				) : null}
				{!empty && filteredItems.length === 0 && (view !== "with-note" || notes.loaded) ? (
					<Status
						dataUi="StudioItemSearchEmpty"
						icon={SearchX}
						title="No matching items"
						description="Try another search or change the **active filters**."
						size="large"
						variant="flat"
					/>
				) : null}
				{filteredItems.length === 0 ? null : (
					<StudioVirtualCollection
						items={filteredItems}
						itemKeyFn={readItemKeyFn}
						renderItemFn={renderItemFn}
						estimatedRowHeight={352}
						gapRem={0.75}
						minColumnWidthRem={19}
					/>
				)}
			</div>
		</StudioSectionPage>
	);
};
