import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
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
import { EditorVisualCard } from "~/resource-authoring/ui/EditorVisualCard";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorSectionShortcutNavigation } from "~/authoring-shell/ui/EditorSectionShortcutNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorVirtualCollection } from "~/editor-control/ui/EditorVirtualCollection";
import type { ImageCatalogFilterSchema } from "~/image-authoring/schema/ImageCatalogFilterSchema";
import { useEditorImageManagerController } from "~/image-authoring/ui/useEditorImageManagerController";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";

interface EditorImageManagerProps {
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

const readImageKeyFn = (resource: ProjectResourceSchema.Type) => resource.uid;

const EditorImageGrid = memo(
	({
		filter,
		query,
		resources,
		usedResourceUids,
	}: {
		readonly filter: ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resources: ReadonlyArray<ProjectResourceSchema.Type>;
		readonly usedResourceUids: ReadonlySet<string>;
	}) => {
		const renderImageFn = useCallback(
			(resource: ProjectResourceSchema.Type) => (
				<EditorVisualCard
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
			<EditorVirtualCollection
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
export const EditorImageManager = (props: EditorImageManagerProps) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const translator = useTranslator();
	const controller = useEditorImageManagerController({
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
				description: "Every image is assigned to a Project role.",
			};
		} else {
			emptyState = {
				icon: SearchX,
				title: "No matching images",
				description: "Try a different search or change the active filters.",
			};
		}
	}
	const importCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorResourceFiles)),
	);
	const importButton =
		importCapability === undefined ? null : (
			<PrimaryButton
				data-action="import images"
				className="h-10 min-h-0 gap-2 px-3 py-0 text-sm"
				data-ui="EditorImageImport"
				cursorIntent={controller.importPending ? "progress" : undefined}
				disabled={controller.importDisabled}
				onClick={controller.openImportFn}
			>
				<ImagePlus className="size-4" />
				{translator.textFn("Import images")}
			</PrimaryButton>
		);
	return (
		<EditorSectionPage
			fillContent={emptyState !== undefined}
			header={
				<header className="flex min-w-0 flex-wrap items-center gap-2">
					<EditorHistoryBackButton
						from={studioEntry}
						to="./editor/items/list"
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
						data-ui="EditorImageImportInput"
						disabled={controller.importDisabled}
						onChange={controller.onFilesChangeFn}
					/>
					<SearchInput
						value={props.inputQuery ?? props.query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-editor-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="EditorImageSearch"
						placeholder={`${translator.textFn("Search images...")} (${controller.resources.length})`}
						onValueChangeFn={props.onQueryChangeFn}
					/>
					{controller.empty ? null : importButton}
				</header>
			}
			secondaryNavigation={
				<EditorSectionBar
					help={
						<EditorPageHelp
							title={translator.textFn("Images")}
							content={<Mx label="Images catalog help" />}
						/>
					}
				>
					<EditorSectionShortcutNavigation
						dataUi="EditorImageFilter"
						enabled={props.filterEnabled}
						onChangeFn={props.onFilterChangeFn}
						options={imageFilters.map((option) => ({
							...option,
							label: translator.textFn(option.label),
						}))}
						value={props.filter}
					/>
				</EditorSectionBar>
			}
			scrollRestorationId="editor-image-list"
		>
			<div
				className="flex flex-1 flex-col"
				data-ui="EditorImageManager"
			>
				{controller.importError === undefined ? null : (
					<p className="mb-3 rounded-xl border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
						{String(controller.importError)}
					</p>
				)}
				{controller.notesLoading ? (
					<p className="mb-3 text-sm text-muted">{translator.textFn("Loading notes…")}</p>
				) : null}
				{controller.notesError === undefined ? null : (
					<p className="mb-3 text-sm text-error-foreground">
						{translator.textFn("Could not load notes.")}
					</p>
				)}
				{controller.importedCount === undefined ? null : (
					<p className="mb-3 text-sm text-success">
						{translator
							.textFn("Imported image count")
							.replace("{count}", String(controller.importedCount))}
					</p>
				)}
				{emptyState === undefined ? null : (
					<Status
						dataUi="EditorImageEmpty"
						description={<Mx label={emptyState.description} />}
						size="large"
						variant="flat"
						icon={emptyState.icon}
						title={translator.textFn(emptyState.title)}
						action={controller.empty ? importButton : undefined}
					/>
				)}
				{controller.resources.length === 0 ? null : (
					<EditorImageGrid
						filter={props.filter}
						query={props.query}
						resources={controller.resources}
						usedResourceUids={controller.usedResourceUids}
					/>
				)}
			</div>
		</EditorSectionPage>
	);
};
