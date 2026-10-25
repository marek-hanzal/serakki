import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioResourceFiles } from "~/resource-authoring/service/StudioResourceFiles";
import { match, P } from "ts-pattern";
import type { ReactNode } from "react";
import { AudioLines, LoaderCircle, Music2, Plus } from "lucide-react";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import type { useStudioAudioResourceManagerController } from "~/audio-authoring/ui/useStudioAudioResourceManagerController";
import type { useStudioAudioResourceListController } from "~/audio-authoring/ui/useStudioAudioResourceListController";
import { StudioAudioResourceList } from "~/audio-authoring/ui/StudioAudioResourceList";

import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";

interface StudioAudioResourceManagerProps extends useStudioAudioResourceListController.Props {
	readonly children?: ReactNode;
	readonly controller: useStudioAudioResourceManagerController.Output;
	readonly extraError?: unknown;
	readonly sidePanel?: ReactNode;
	readonly renderResourceActionFn?: (resource: ProjectResourceSchema.Type) => ReactNode;
	readonly secondaryActions?: ReactNode;
	readonly secondaryNavigation: ReactNode;
	readonly headerActions?: ReactNode;
	readonly importEnabled?: boolean;
	readonly emptyDescription?: ReactNode;
	readonly notice?: ReactNode;
	readonly help?: ReactNode;
	readonly backTo?: "./items/list" | "./playlists";
	readonly selection?: StudioAudioResourceList.Selection;
}

/** Renders the shared Music/SFX library, import controls and lazy preview rows. */
export const StudioAudioResourceManager = ({
	children,
	controller,
	extraError,
	sidePanel,
	revealedResource,
	onResourceDragStartFn,
	onResourceDragEndFn,
	renderResourceActionFn,
	resources,
	secondaryActions,
	secondaryNavigation,
	headerActions,
	importEnabled = true,
	emptyDescription,
	notice,
	help,
	backTo = "./items/list",
	selection,
}: StudioAudioResourceManagerProps) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const translator = useTranslator();
	const music = controller.type === "music";
	const Icon = music ? Music2 : AudioLines;
	const title = music ? translator.textFn("Music") : translator.textFn("SFX");
	const libraryEmptyDescription = music
		? translator.textFn("Import audio files to create the project music library.")
		: translator.textFn("Import audio files to create the project sound effects library.");
	const emptyTitle = music
		? translator.textFn("No music yet")
		: translator.textFn("No sound effects yet");
	const noMatchTitle = music
		? translator.textFn("No matching music")
		: translator.textFn("No matching sound effects");
	const dataUiPrefix = music ? "StudioMusic" : "StudioSfx";
	const importCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioResourceFiles)),
	);
	const error = controller.importError ?? extraError ?? controller.playbackError;
	const errorMessage = match(error)
		.with(undefined, () => undefined)
		.with(P.instanceOf(Error), (error) => error.message)
		.otherwise((error) => String(error));
	const importButton =
		!importEnabled || importCapability?.types.includes(controller.type) !== true ? null : (
			<PrimaryButton
				data-action={`import ${controller.type}`}
				className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
				cursorIntent={controller.importPending ? "progress" : undefined}
				disabled={controller.importDisabled}
				data-ui={`${dataUiPrefix}Import`}
				onClick={controller.openFilesImportFn}
			>
				{controller.importPending ? (
					<LoaderCircle className="size-4 animate-spin" />
				) : (
					<Plus className="size-4" />
				)}
				{match({
					pending: controller.importPending,
					type: controller.type,
				})
					.with(
						{
							pending: true,
							type: "music",
						},
						() => translator.textFn("Importing music…"),
					)
					.with(
						{
							pending: true,
							type: "sfx",
						},
						() => translator.textFn("Importing SFX…"),
					)
					.with(
						{
							pending: false,
							type: "music",
						},
						() => translator.textFn("Import music"),
					)
					.with(
						{
							pending: false,
							type: "sfx",
						},
						() => translator.textFn("Import SFX"),
					)
					.exhaustive()}
			</PrimaryButton>
		);

	return (
		<StudioSectionPage
			contentMode="viewport"
			header={
				<header className="flex min-w-0 items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						params={{
							projectId: project.projectId,
						}}
						to={backTo}
					/>
					<SearchInput
						value={controller.query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui={`${dataUiPrefix}Search`}
						placeholder={`${music ? translator.textFn("Search music…") : translator.textFn("Search SFX…")} (${controller.totalResourceCount})`}
						onValueChangeFn={controller.setQueryFn}
					/>
					<label className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-muted">
						{translator.textFn("Volume")}
						<input
							type="number"
							className="w-16 bg-transparent text-right text-foreground outline-none"
							data-ui={`${dataUiPrefix}Volume`}
							min={0}
							max={100}
							value={controller.volume}
							onChange={(event) =>
								controller.setVolumeFn(event.currentTarget.valueAsNumber || 0)
							}
						/>
					</label>
					{importButton}
					{headerActions}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar
					actions={secondaryActions}
					help={
						help ?? (
							<StudioPageHelp
								content={
									music ? <Mx label="Music help" /> : <Mx label="SFX help" />
								}
								title={title}
							/>
						)
					}
				>
					{secondaryNavigation}
				</StudioSectionBar>
			}
		>
			<div
				className="flex h-full min-h-0 min-w-0"
				data-ui={`${dataUiPrefix}Manager`}
			>
				{!importEnabled ? null : (
					<input
						ref={controller.filesInputRef}
						className="hidden"
						type="file"
						accept="audio/*,.aac,.flac,.m4a,.mp3,.ogg,.opus,.wav,.webm"
						multiple
						data-ui={`${dataUiPrefix}ImportInput`}
						disabled={controller.importDisabled}
						onChange={controller.onFilesChangeFn}
					/>
				)}
				<div
					className="h-full min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 pb-[50dvh]"
					data-ui={`${dataUiPrefix}Scroll`}
				>
					{notice}
					{errorMessage === undefined ? null : (
						<p
							className="mb-3 rounded-xl border border-error-border bg-error-surface p-3 text-sm text-error-foreground"
							data-ui={`${dataUiPrefix}Error`}
						>
							{errorMessage}
						</p>
					)}
					{children ??
						(resources.length === 0 ? (
							<Status
								action={importButton}
								dataUi={`${dataUiPrefix}Empty`}
								description={
									controller.totalResourceCount === 0
										? (emptyDescription ?? libraryEmptyDescription)
										: translator.textFn("No audio matches the current filters.")
								}
								icon={Icon}
								size="large"
								title={
									controller.totalResourceCount === 0 ? emptyTitle : noMatchTitle
								}
								variant="flat"
							/>
						) : (
							<StudioAudioResourceList
								controller={controller}
								type={controller.type}
								resources={resources}
								revealedResource={revealedResource}
								onResourceDragStartFn={onResourceDragStartFn}
								onResourceDragEndFn={onResourceDragEndFn}
								renderResourceActionFn={renderResourceActionFn}
								selection={selection}
							/>
						))}
				</div>
				{sidePanel === undefined ? null : (
					<div
						className="h-full min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain border-l border-control-border p-3 pb-[50dvh]"
						data-ui={`${dataUiPrefix}SidePanel`}
					>
						{sidePanel}
					</div>
				)}
			</div>
		</StudioSectionPage>
	);
};
