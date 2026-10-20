import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { EditorVisualCard } from "~/resource-authoring/ui/EditorVisualCard";
import { match, P } from "ts-pattern";
import { Tx } from "~/translation/ui/Tx";
import type { ArtworkCatalogFilterSchema } from "~/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorSectionShortcutNavigation } from "~/authoring-shell/ui/EditorSectionShortcutNavigation";
import { Mx } from "~/translation/ui/Mx";
import { BadgeCheck, ImageOff, Images, type LucideIcon, NotebookPen, SearchX } from "lucide-react";
import { memo, useCallback, useMemo } from "react";
import { EditorVirtualCollection } from "~/editor-control/ui/EditorVirtualCollection";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { useEditorArtworkManagerController } from "~/artwork-authoring/ui/useEditorArtworkManagerController";
import { Status } from "~/ui/ui/Status";
import { SearchInput } from "~/ui/ui/SearchInput";
import { useTranslator } from "~/translation/ui/useTranslator";

interface EditorArtworkManagerProps extends useEditorArtworkManagerController.Props {
	readonly filterEnabled?: boolean;
	readonly onFilterChangeFn: (filter: ArtworkCatalogFilterSchema.Type) => void;
	readonly inputQuery?: string;
	readonly onQueryChangeFn: (query: string) => void;
}

const artworkFilters = [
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
] as const satisfies ReadonlyArray<{
	readonly label: string;
	readonly shortcut: string;
	readonly icon: LucideIcon;
	readonly value: ArtworkCatalogFilterSchema.Type;
}>;

const artworkCatalogStatuses = {
	empty: {
		dataUi: "EditorArtworkEmpty",
		description: "Import square images to start the Artwork library.",
		icon: Images,
		title: "No artwork yet",
	},
	"no-matches": {
		dataUi: "EditorArtworkFilteredEmpty",
		description: "Try a different search or change the active filters.",
		icon: SearchX,
		title: "No matching artwork",
	},
	"unused-empty": {
		dataUi: "EditorArtworkFilteredEmpty",
		description: "Every artwork is referenced by the current project.",
		icon: BadgeCheck,
		title: "No unused artwork",
	},
} as const satisfies Record<
	useEditorArtworkManagerController.CatalogState,
	{
		readonly dataUi: string;
		readonly description: string;
		readonly icon: LucideIcon;
		readonly title: string;
	}
>;

interface EditorArtworkGridProps {
	readonly filter: ArtworkCatalogFilterSchema.Type;
	readonly query: string;
	readonly resources: ProjectPayloadSchema.Type["resources"];
}

const readArtworkKeyFn = (resource: ProjectPayloadSchema.Type["resources"][number]) => resource.uid;

const EditorArtworkGrid = memo(({ filter, query, resources }: EditorArtworkGridProps) => {
	const project = useEditorProject();
	const usedResourceUids = useMemo(
		() =>
			new Set(readGameResourceUsagesFn(project.config).map(({ resourceUid }) => resourceUid)),
		[
			project.config,
		],
	);
	const renderArtworkFn = useCallback(
		(resource: ProjectPayloadSchema.Type["resources"][number]) => (
			<EditorVisualCard
				type="artwork"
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
			itemKeyFn={readArtworkKeyFn}
			renderItemFn={renderArtworkFn}
			estimatedRowHeight={332}
			gapRem={0.75}
			minColumnWidthRem={19}
		/>
	);
});

export const EditorArtworkManager = (props: EditorArtworkManagerProps) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const translator = useTranslator();
	const controller = useEditorArtworkManagerController({
		filter: props.filter,
		query: props.query,
	});
	const catalogStatus =
		controller.catalogState === undefined
			? undefined
			: artworkCatalogStatuses[controller.catalogState];
	const importError = match(controller.importError)
		.with(undefined, () => undefined)
		.with(P.instanceOf(Error), (error) => error.message)
		.otherwise((error) => String(error));
	const importSuccess =
		controller.importedCount === undefined
			? undefined
			: `${translator.textFn("Imported artwork")}: ${controller.importedCount}`;
	const busy = controller.importPending;
	const importCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorResourceFiles)),
	);
	const importButton =
		importCapability === undefined ? null : (
			<PrimaryButton
				data-action="import artwork"
				className="h-10 min-h-0 gap-2 px-3 py-0 text-sm"
				cursorIntent={busy ? "progress" : undefined}
				data-ui="EditorArtworkImport"
				disabled={controller.importDisabled}
				onClick={controller.openFilesImportFn}
			>
				<Images className="size-4" />
				<Tx label="Import artwork" />
			</PrimaryButton>
		);

	return (
		<EditorSectionPage
			fillContent={catalogStatus !== undefined}
			header={
				<header className="flex min-w-0 flex-wrap items-center gap-2">
					<EditorHistoryBackButton
						from={studioEntry}
						params={{
							projectId: project.projectId,
						}}
						to="./editor/items/list"
					/>
					<input
						ref={controller.filesInputRef}
						type="file"
						accept=".png,.webp,.avif"
						multiple
						className="hidden"
						data-ui="EditorArtworkImportInput"
						disabled={controller.importDisabled}
						onChange={controller.onFilesChangeFn}
					/>
					<SearchInput
						value={props.inputQuery ?? props.query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-editor-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="EditorArtworkSearch"
						placeholder={`${translator.textFn("Search artwork…")} (${controller.resources.length})`}
						onValueChangeFn={props.onQueryChangeFn}
					/>
					{controller.catalogState === "empty" ? null : importButton}
				</header>
			}
			secondaryNavigation={
				<EditorSectionBar
					help={
						<EditorPageHelp
							title={translator.textFn("Artwork")}
							content={<Mx label="Artwork catalog help" />}
						/>
					}
				>
					<EditorSectionShortcutNavigation
						dataUi="EditorArtworkFilter"
						enabled={props.filterEnabled}
						onChangeFn={props.onFilterChangeFn}
						options={artworkFilters.map((option) => ({
							...option,
							label: translator.textFn(option.label),
						}))}
						value={props.filter}
					/>
				</EditorSectionBar>
			}
			scrollRestorationId="editor-artwork-list"
		>
			<div
				className="flex flex-1 flex-col"
				data-ui="EditorArtworkManager"
			>
				{importError === undefined ? null : (
					<p
						className="mb-3 rounded-xl border border-error-border bg-error-surface p-3 text-sm text-error-foreground"
						data-ui="EditorArtworkImportError"
					>
						{importError}
					</p>
				)}
				{importSuccess === undefined ? null : (
					<p
						className="mb-3 text-sm text-success"
						data-ui="EditorArtworkImportSuccess"
					>
						{importSuccess}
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
				{catalogStatus === undefined ? null : (
					<Status
						dataUi={catalogStatus.dataUi}
						description={<Mx label={catalogStatus.description} />}
						size="large"
						variant="flat"
						icon={catalogStatus.icon}
						title={translator.textFn(catalogStatus.title)}
						action={controller.catalogState === "empty" ? importButton : undefined}
					/>
				)}
				{controller.resources.length === 0 ? null : (
					<EditorArtworkGrid
						filter={props.filter}
						query={props.query}
						resources={controller.resources}
					/>
				)}
			</div>
		</EditorSectionPage>
	);
};
