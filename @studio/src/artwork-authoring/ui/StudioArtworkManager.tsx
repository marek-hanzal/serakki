// long-file: 322 lines; one Artwork library page: channel filters, catalog states, import controls and the virtual card grid bind one manager controller.
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { Markdown } from "~/primitive/ui/Markdown";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { StudioVisualCard } from "~studio/resource-authoring/ui/StudioVisualCard";
import { match, P } from "ts-pattern";
import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { BadgeCheck, ImageOff, Images, type LucideIcon, NotebookPen, SearchX } from "lucide-react";
import { memo, useCallback, useMemo } from "react";
import { StudioVirtualCollection } from "~studio/studio-control/ui/StudioVirtualCollection";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { useStudioArtworkManagerController } from "~studio/artwork-authoring/ui/useStudioArtworkManagerController";
import { Status } from "~/primitive/ui/Status";
import { SearchInput } from "~/primitive/ui/SearchInput";

interface StudioArtworkManagerProps extends useStudioArtworkManagerController.Props {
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
	{
		label: "Albedo",
		value: "albedo",
		shortcut: "b",
	},
	{
		label: "Normal map",
		value: "normal",
		shortcut: "n",
	},
	{
		label: "Roughness",
		value: "roughness",
		shortcut: "r",
	},
	{
		label: "Metallic",
		value: "metallic",
		shortcut: "m",
	},
	{
		label: "Specular",
		value: "specular",
		shortcut: "s",
	},
	{
		label: "Translucency",
		value: "translucency",
		shortcut: "t",
	},
	{
		label: "Thickness",
		value: "thickness",
		shortcut: "h",
	},
	{
		label: "Emissive",
		value: "emissive",
		shortcut: "e",
	},
	{
		label: "Glow",
		value: "glow",
		shortcut: "g",
	},
] as const satisfies ReadonlyArray<
	StudioSectionShortcutNavigation.Option<ArtworkCatalogFilterSchema.Type>
>;

const artworkCatalogStatuses = {
	empty: {
		dataUi: "StudioArtworkEmpty",
		description: "Import square images to start the Artwork library.",
		icon: Images,
		title: "No artwork yet",
	},
	"no-matches": {
		dataUi: "StudioArtworkFilteredEmpty",
		description: "Try another search or change the **active filters**.",
		icon: SearchX,
		title: "No matching artwork",
	},
	"unused-empty": {
		dataUi: "StudioArtworkFilteredEmpty",
		description: "Every Artwork is used somewhere in this project.",
		icon: BadgeCheck,
		title: "No unused artwork",
	},
} as const satisfies Record<
	useStudioArtworkManagerController.CatalogState,
	{
		readonly dataUi: string;
		readonly description: string;
		readonly icon: LucideIcon;
		readonly title: string;
	}
>;

interface StudioArtworkGridProps {
	readonly filter: ArtworkCatalogFilterSchema.Type;
	readonly query: string;
	readonly resources: ProjectPayloadSchema.Type["resources"];
}

const readArtworkKeyFn = (resource: ProjectPayloadSchema.Type["resources"][number]) => resource.uid;

const StudioArtworkGrid = memo(({ filter, query, resources }: StudioArtworkGridProps) => {
	const project = useStudioProject();
	const usedResourceUids = useMemo(
		() =>
			new Set(readGameResourceUsagesFn(project.config).map(({ resourceUid }) => resourceUid)),
		[
			project.config,
		],
	);
	const renderArtworkFn = useCallback(
		(resource: ProjectPayloadSchema.Type["resources"][number]) => (
			<StudioVisualCard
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
		<StudioVirtualCollection
			items={resources}
			itemKeyFn={readArtworkKeyFn}
			renderItemFn={renderArtworkFn}
			estimatedRowHeight={332}
			gapRem={0.75}
			minColumnWidthRem={19}
		/>
	);
});

export const StudioArtworkManager = (props: StudioArtworkManagerProps) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const controller = useStudioArtworkManagerController({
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
			: `Imported artwork: ${controller.importedCount}`;
	const busy = controller.importPending;
	const importCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioResourceFiles)),
	);
	const importButton =
		importCapability === undefined ? null : (
			<PrimaryButton
				data-action="import artwork"
				className="h-10 min-h-0 gap-2 px-3 py-0 text-sm"
				cursorIntent={busy ? "progress" : undefined}
				data-ui="StudioArtworkImport"
				disabled={controller.importDisabled}
				onClick={controller.openFilesImportFn}
			>
				<Images className="size-4" />
				Import artwork
			</PrimaryButton>
		);

	return (
		<StudioSectionPage
			fillContent={catalogStatus !== undefined}
			header={
				<header className="flex min-w-0 flex-wrap items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						params={{
							projectId: project.projectId,
						}}
						to="./items/list"
					/>
					<input
						ref={controller.filesInputRef}
						type="file"
						accept=".png,.webp,.avif"
						multiple
						className="hidden"
						data-ui="StudioArtworkImportInput"
						disabled={controller.importDisabled}
						onChange={controller.onFilesChangeFn}
					/>
					<SearchInput
						value={props.inputQuery ?? props.query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="StudioArtworkSearch"
						placeholder={`Search artwork… (${controller.resources.length})`}
						onValueChangeFn={props.onQueryChangeFn}
					/>
					{controller.catalogState === "empty" ? null : importButton}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar
					help={
						<StudioPageHelp
							title="Artwork"
							content={
								<Markdown>
									{
										"**Artwork is the library of square pictures used by Items and their effects.** Import a picture, then select it in an Item's Artwork tab. You can also use Artwork for cursors or pictures in game text.\n\nOpen an entry to rename it, replace its picture or compare the original with the version included in the game. **Usage** shows where it is used, and **Notes** keeps your art direction alongside it.\n\n**Unused** finds Artwork that nothing in the saved project uses. **With note** finds entries with design notes attached. **Albedo**, **Normal map**, **Roughness**, **Metallic**, **Specular**, **Translucency**, **Thickness**, **Emissive** and **Glow** show Artwork assigned to that Material channel, including Materials not yet used by Items. An Artwork can appear in several channels. Remove or replace the uses listed in Usage before deleting an entry."
									}
								</Markdown>
							}
						/>
					}
				>
					<StudioSectionShortcutNavigation
						dataUi="StudioArtworkFilter"
						enabled={props.filterEnabled}
						onChangeFn={props.onFilterChangeFn}
						options={artworkFilters}
						value={props.filter}
					/>
				</StudioSectionBar>
			}
			scrollRestorationId="studio-artwork-list"
		>
			<div
				className="flex flex-1 flex-col gap-4"
				data-ui="StudioArtworkManager"
			>
				<FormSectionDivider title="Artwork" />
				{importError === undefined ? null : (
					<p
						className="mb-3 rounded-xl border border-error-border bg-error-surface p-3 text-sm text-error-foreground"
						data-ui="StudioArtworkImportError"
					>
						{importError}
					</p>
				)}
				{importSuccess === undefined ? null : (
					<p
						className="mb-3 text-sm text-success"
						data-ui="StudioArtworkImportSuccess"
					>
						{importSuccess}
					</p>
				)}
				{controller.notesLoading ? (
					<p className="mb-3 text-sm text-muted">Loading notes…</p>
				) : null}
				{controller.notesError === undefined ? null : (
					<p className="mb-3 text-sm text-error-foreground">Could not load notes.</p>
				)}
				{catalogStatus === undefined ? null : (
					<Status
						dataUi={catalogStatus.dataUi}
						description={<Markdown>{catalogStatus.description}</Markdown>}
						size="large"
						variant="flat"
						icon={catalogStatus.icon}
						title={catalogStatus.title}
						action={controller.catalogState === "empty" ? importButton : undefined}
					/>
				)}
				{controller.resources.length === 0 ? null : (
					<StudioArtworkGrid
						filter={props.filter}
						query={props.query}
						resources={controller.resources}
					/>
				)}
			</div>
		</StudioSectionPage>
	);
};
