// long-file: 374 lines; one shared Music/SFX library page composition: its header controls, default help, library content and an optional hosted draft's Save/Discard chrome over one page frame.
import type { z } from "zod";
import { StudioFormLayout } from "~studio/studio-control/ui/StudioFormLayout";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { Markdown } from "~/primitive/ui/Markdown";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { match, P } from "ts-pattern";
import type { ReactNode } from "react";
import { AudioLines, LoaderCircle, Music2, Plus } from "lucide-react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import type { useStudioAudioResourceManagerController } from "~studio/audio-authoring/ui/useStudioAudioResourceManagerController";
import type { useStudioAudioResourceListController } from "~studio/audio-authoring/ui/useStudioAudioResourceListController";
import { StudioAudioResourceList } from "~studio/audio-authoring/ui/StudioAudioResourceList";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import type { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { StudioFormActions } from "~studio/studio-control/ui/StudioFormActions";
import { StudioFormLock } from "~studio/studio-control/ui/StudioFormLock";
import { useStudioFormSave } from "~studio/studio-control/ui/useStudioFormSave";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";

import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";

interface StudioAudioResourceManagerProps extends useStudioAudioResourceListController.Props {
	readonly children?: ReactNode;
	readonly contentMode?: "scroll" | "viewport";
	readonly formLayout?: boolean;
	readonly heading?: ReactNode;
	readonly controller: useStudioAudioResourceManagerController.Output;
	readonly extraError?: unknown;
	readonly sidePanel?: ReactNode;
	readonly renderResourceActionFn?: (
		resource: z.infer<typeof ResourceProjectionSchema>,
	) => ReactNode;
	readonly secondaryNavigation: ReactNode;
	readonly headerActions?: ReactNode;
	readonly headerTitle?: ReactNode;
	readonly importEnabled?: boolean;
	readonly emptyDescription?: ReactNode;
	/** A library page that edits a catalogue draft (Playlist Edit) gets the shared form Save/Discard. */
	readonly draft?: useStudioCatalogEntryDraft.SaveState;
	readonly help?: ReactNode;
	/** A saved Playlist's Edit goes back to its View; libraries go back to their list. */
	readonly backTo?:
		| "/studio/$projectId/items/list"
		| "/studio/$projectId/playlists"
		| {
				readonly to: "/studio/$projectId/playlists/$playlistUid/detail";
				readonly playlistUid: number;
		  };
	readonly selection?: StudioAudioResourceList.Selection;
}

/** A hosted draft registers the form's Save/Discard shortcuts only while it exists. */
const DraftActions = ({ draft }: { readonly draft: useStudioCatalogEntryDraft.SaveState }) => (
	<StudioFormActions
		{...useStudioFormSave({
			draft,
		})}
	/>
);

/** Renders the shared Music/SFX library, import controls and lazy preview rows. */
export const StudioAudioResourceManager = ({
	children,
	contentMode = "scroll",
	formLayout = false,
	heading,
	controller,
	extraError,
	sidePanel,
	revealedResource,
	onResourceDragStartFn,
	onResourceDragEndFn,
	renderResourceActionFn,
	resources,
	secondaryNavigation,
	headerActions,
	headerTitle,
	importEnabled = true,
	emptyDescription,
	draft,
	help,
	backTo = "/studio/$projectId/items/list",
	selection,
}: StudioAudioResourceManagerProps) => {
	const project = useStudioProject();
	const music = controller.type === "music";
	const Icon = music ? Music2 : AudioLines;
	const title = music ? "Tracks" : "SFX";
	const libraryEmptyDescription = music
		? "Import audio files to create the project track library."
		: "Import audio files to create the project sound effects library.";
	const emptyTitle = music ? "No tracks yet" : "No sound effects yet";
	const noMatchTitle = music ? "No matching tracks" : "No matching sound effects";
	const dataUiPrefix = music ? "StudioMusic" : "StudioSfx";
	const importCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioResourceFiles)),
	);
	// A draft error keeps the shared form recovery (Refresh on a revision conflict); an import error wins.
	const formError = controller.importError === undefined ? draft?.error : undefined;
	const error =
		formError === undefined
			? (controller.importError ?? extraError ?? controller.playbackError)
			: undefined;
	const errorMessage = match(error)
		.with(undefined, () => undefined)
		.with(P.instanceOf(Error), (error) => error.message)
		.otherwise((error) => String(error));
	const importButton =
		!importEnabled || importCapability === undefined ? null : (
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
						() => "Importing tracks…",
					)
					.with(
						{
							pending: true,
							type: "sfx",
						},
						() => "Importing SFX…",
					)
					.with(
						{
							pending: false,
							type: "music",
						},
						() => "Import tracks",
					)
					.with(
						{
							pending: false,
							type: "sfx",
						},
						() => "Import SFX",
					)
					.exhaustive()}
			</PrimaryButton>
		);

	/** A hosted draft locks the rows inside each scroll container, so a locked list still scrolls. */
	const lockFn = (node: ReactNode) =>
		draft === undefined ? node : <StudioFormLock saving={draft.pending}>{node}</StudioFormLock>;

	const body = (
		<div
			className="flex h-full min-h-0 min-w-0"
			data-ui={`${dataUiPrefix}Manager`}
		>
			{!importEnabled
				? null
				: lockFn(
						<input
							ref={controller.filesInputRef}
							className="hidden"
							type="file"
							accept="audio/*,.aac,.flac,.m4a,.mp3,.ogg,.opus,.wav,.webm"
							multiple
							data-ui={`${dataUiPrefix}ImportInput`}
							disabled={controller.importDisabled}
							onChange={controller.onFilesChangeFn}
						/>,
					)}
			<Scrollable
				axis={contentMode === "scroll" ? "vertical" : "none"}
				className="h-full min-h-0 min-w-0 flex-1 p-3 data-[ui-content-mode=scroll]:pb-[50dvh] data-[ui-content-mode=viewport]:flex data-[ui-content-mode=viewport]:flex-col data-[ui-content-mode=viewport]:overflow-hidden data-[ui-form-layout=true]:p-0"
				{...readDataUiFn({
					dataUi: `${dataUiPrefix}Scroll`,
					state: {
						contentMode,
						formLayout,
					},
				})}
			>
				{lockFn(
					<>
						{heading === null ? null : (
							<div className="mb-4">
								{heading ?? <FormSectionDivider title={title} />}
							</div>
						)}
						{draft?.missing ? <StudioDraftUnavailableNotice /> : null}
						{formError === undefined ? null : (
							<div className="mb-3">
								<StudioFormError error={formError} />
							</div>
						)}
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
											: "No audio matches the current filters."
									}
									icon={Icon}
									size="large"
									title={
										controller.totalResourceCount === 0
											? emptyTitle
											: noMatchTitle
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
					</>,
				)}
			</Scrollable>
			{sidePanel === undefined ? null : (
				<Scrollable
					className="h-full min-h-0 min-w-0 flex-1 border-l border-control-border p-3 pb-[50dvh]"
					data-ui={`${dataUiPrefix}SidePanel`}
				>
					{lockFn(sidePanel)}
				</Scrollable>
			)}
		</div>
	);

	return (
		<StudioSectionPage
			contentMode="viewport"
			header={
				<header className="flex min-w-0 items-center gap-2">
					{match(backTo)
						.with(P.string, (to) => (
							<StudioHistoryBackButton
								params={{
									projectId: project.projectId,
								}}
								to={to}
							/>
						))
						.with(
							{
								to: "/studio/$projectId/playlists/$playlistUid/detail",
							},
							({ to, playlistUid }) => (
								<StudioHistoryBackButton
									params={{
										projectId: project.projectId,
										playlistUid,
									}}
									to={to}
								/>
							),
						)
						.exhaustive()}
					{headerTitle === undefined ? null : (
						<div className="min-w-0 max-w-[25%]">{headerTitle}</div>
					)}
					<SearchInput
						value={controller.query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui={`${dataUiPrefix}Search`}
						placeholder={`${music ? "Search tracks…" : "Search SFX…"} (${controller.totalResourceCount})`}
						onValueChangeFn={controller.setQueryFn}
					/>
					<label className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-muted">
						Volume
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
					{draft === undefined ? null : <DraftActions draft={draft} />}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar
					help={
						help ?? (
							<StudioPageHelp
								content={
									music ? (
										<Markdown>
											{
												"Build the track library for your game. Import songs, find them quickly, and preview how they sound before using them in the game.\n\n- Create and edit song selections in **Playlists**, then **Save** or **Discard** the draft.\n- A playlist can be the **Default on start**. Without one, the game starts in silence; **Playlist** outcomes can start music later.\n- **Unused** shows songs that are not assigned to any playlist.\n- Song names come from the imported filenames.\n- **Play** previews one song at a time.\n- **Volume** changes only the preview volume on this page.\n"
											}
										</Markdown>
									) : (
										<Markdown>
											{
												"Build the sound effects library for your game. Import sounds, find them quickly, and preview how they sound before assigning them to gameplay events.\n\n- Sound effect names come from the imported filenames.\n- Drag a sound from the left library onto an event slot on the right to assign it or replace its current sound.\n- Assigned sounds carry a check badge. Empty slots remain visible while filtering the library.\n- Click an assigned sound in a slot to reveal and highlight it in the library. This clears the library filters.\n- **Play** previews one sound effect at a time, from either the library or an assigned slot.\n- Use the slot's remove button to clear its assignment.\n- **Volume** changes only the preview volume on this page.\n- Imported sounds automatically trim silence from the beginning and end.\n"
											}
										</Markdown>
									)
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
			{/* This decision settles the pending Save, so it must stay outside the locked body. */}
			{draft === undefined ? null : (
				<StudioDraftConflictDialog confirmation={draft.confirmation} />
			)}
			{formLayout ? (
				<div className="h-full min-h-0 min-w-0 overflow-hidden px-6 [scrollbar-gutter:stable]">
					<StudioFormLayout fill>{body}</StudioFormLayout>
				</div>
			) : (
				body
			)}
		</StudioSectionPage>
	);
};
