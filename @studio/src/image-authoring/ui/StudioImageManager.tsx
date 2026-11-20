// long-file: 268 lines; one Image library page: filters, empty states, import controls and the virtual card grid bind one manager controller.
import type { z } from "zod";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { Markdown } from "~/primitive/ui/Markdown";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import {
	ImageOff,
	Images,
	SearchX,
	BadgeCheck,
	ImagePlus,
	NotebookPen,
	type LucideIcon,
} from "lucide-react";
import { memo, useCallback } from "react";
import { StudioVisualCard } from "~studio/resource-authoring/ui/StudioVisualCard";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioVirtualCollection } from "~studio/studio-control/ui/StudioVirtualCollection";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { useStudioImageManagerController } from "~studio/image-authoring/ui/useStudioImageManagerController";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";

interface StudioImageManagerProps {
	readonly filterEnabled?: boolean;
	readonly filter: ImageCatalogFilterSchema.Type;
	readonly query: string;
	readonly inputQuery?: string;
	readonly onFilterChangeFn: (filter: ImageCatalogFilterSchema.Type) => void;
	readonly onQueryChangeFn: (query: string) => void;
}

const imageFilters = [
	{
		icon: Images,
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		icon: ImageOff,
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
	{
		icon: NotebookPen,
		label: "With note",
		value: "with-note",
		shortcut: "w",
	},
] as const;

const readImageKeyFn = (resource: z.infer<typeof ResourceProjectionSchema>) => resource.uid;

const StudioImageGrid = memo(
	({
		filter,
		query,
		resources,
		usedResourceUids,
	}: {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resources: ReadonlyArray<z.infer<typeof ResourceProjectionSchema>>;
		readonly usedResourceUids: ReadonlySet<IdSchema.Type>;
	}) => {
		const renderImageFn = useCallback(
			(resource: z.infer<typeof ResourceProjectionSchema>) => (
				<StudioVisualCard
					type="image"
					filter={filter}
					query={query}
					resource={resource}
					unused={!usedResourceUids.has(resource.uid)}
				/>
			),
			[
				filter,
				query,
				usedResourceUids,
			],
		);
		return (
			<StudioVirtualCollection
				items={resources}
				itemKeyFn={readImageKeyFn}
				renderItemFn={renderImageFn}
				estimatedRowHeight={332}
				gapRem={0.75}
				minColumnWidthRem={19}
			/>
		);
	},
);

/** Standalone catalog for general Image resources, independent of their Project roles. */
export const StudioImageManager = (props: StudioImageManagerProps) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const controller = useStudioImageManagerController({
		filter: props.filter,
		query: props.query,
	});
	let emptyState:
		| {
				readonly icon: LucideIcon;
				readonly title: string;
				readonly description: string;
		  }
		| undefined;
	if (controller.empty) {
		emptyState = {
			icon: Images,
			title: "No images yet",
			description: "Import images to start the library.",
		};
	} else if (
		!controller.notesLoading &&
		controller.notesError === undefined &&
		controller.resources.length === 0
	) {
		if (props.filter === "unused" && props.query.trim() === "") {
			emptyState = {
				icon: BadgeCheck,
				title: "No unused images",
				description: "Every Image is used somewhere in this project.",
			};
		} else {
			emptyState = {
				icon: SearchX,
				title: "No matching images",
				description: "Try another search or change the **active filters**.",
			};
		}
	}
	const importCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioResourceFiles)),
	);
	const importButton =
		importCapability === undefined ? null : (
			<PrimaryButton
				data-action="import images"
				className="h-10 min-h-0 gap-2 px-3 py-0 text-sm"
				data-ui="StudioImageImport"
				cursorIntent={controller.importPending ? "progress" : undefined}
				disabled={controller.importDisabled}
				onClick={controller.openImportFn}
			>
				<ImagePlus className="size-4" />
				Import images
			</PrimaryButton>
		);
	return (
		<StudioSectionPage
			fillContent={emptyState !== undefined}
			header={
				<header className="flex min-w-0 flex-wrap items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						to="./items/list"
						params={{
							projectId: project.projectId,
						}}
					/>
					<input
						ref={controller.fileInputRef}
						type="file"
						accept=".png,.webp,.avif"
						multiple
						className="hidden"
						data-ui="StudioImageImportInput"
						disabled={controller.importDisabled}
						onChange={controller.onFilesChangeFn}
					/>
					<SearchInput
						value={props.inputQuery ?? props.query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="StudioImageSearch"
						placeholder={`Search images... (${controller.resources.length})`}
						onValueChangeFn={props.onQueryChangeFn}
					/>
					{controller.empty ? null : importButton}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar
					help={
						<StudioPageHelp
							title="Images"
							content={
								<Markdown>
									{
										"**Images are pictures that keep their original shape.** Use them for the Hero or illustrations in game text. For square Item pictures, use Artwork instead.\n\nImport a picture, then open it to rename or replace it, compare the original with the version included in the game, or add design Notes. **Usage** shows where it is used in your saved project.\n\n**Unused** finds Images that nothing in the saved project uses. **With note** finds entries with design notes attached. Remove or replace the uses listed in Usage before deleting an entry."
									}
								</Markdown>
							}
						/>
					}
				>
					<StudioSectionShortcutNavigation
						dataUi="StudioImageFilter"
						enabled={props.filterEnabled}
						onChangeFn={props.onFilterChangeFn}
						options={imageFilters}
						value={props.filter}
					/>
				</StudioSectionBar>
			}
			scrollRestorationId="studio-image-list"
		>
			<div
				className="flex flex-1 flex-col gap-4"
				data-ui="StudioImageManager"
			>
				<FormSectionDivider title="Images" />
				{controller.importError === undefined ? null : (
					<p className="mb-3 rounded-xl border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
						{String(controller.importError)}
					</p>
				)}
				{controller.notesLoading ? (
					<p className="mb-3 text-sm text-muted">Loading notes…</p>
				) : null}
				{controller.notesError === undefined ? null : (
					<p className="mb-3 text-sm text-error-foreground">Could not load notes.</p>
				)}
				{controller.importedCount === undefined ? null : (
					<p className="mb-3 text-sm text-success">
						{`Imported ${controller.importedCount} image resources.`}
					</p>
				)}
				{emptyState === undefined ? null : (
					<Status
						dataUi="StudioImageEmpty"
						description={<Markdown>{emptyState.description}</Markdown>}
						size="large"
						variant="flat"
						icon={emptyState.icon}
						title={emptyState.title}
						action={controller.empty ? importButton : undefined}
					/>
				)}
				{controller.resources.length === 0 ? null : (
					<StudioImageGrid
						filter={props.filter}
						query={props.query}
						resources={controller.resources}
						usedResourceUids={controller.usedResourceUids}
					/>
				)}
			</div>
		</StudioSectionPage>
	);
};
