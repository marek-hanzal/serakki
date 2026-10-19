import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { match, P } from "ts-pattern";
import type { ReactNode } from "react";
import { AudioLines, LoaderCircle, Music2, Pause, Play, Plus, Trash2 } from "lucide-react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import type { useEditorAudioResourceManagerController } from "~/audio-authoring/ui/useEditorAudioResourceManagerController";
import { useEditorAudioResourceListController } from "~/audio-authoring/ui/useEditorAudioResourceListController";
import { EditorAudioFormatsAtom } from "~/audio-authoring/atom/EditorAudioFormatsAtom";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { Link } from "@tanstack/react-router";

import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { PrimaryButton } from "~/ui/ui/Button";
import { LinkButton, LinkButtonLink } from "~/ui/ui/LinkButton";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";

interface EditorAudioResourceManagerProps extends useEditorAudioResourceListController.Props {
	readonly controller: useEditorAudioResourceManagerController.Output;
	readonly extraError?: unknown;
	readonly sidePanel?: ReactNode;
	readonly renderResourceActionFn?: (resource: ProjectResourceSchema.Type) => ReactNode;
	readonly secondaryActions?: ReactNode;
	readonly secondaryNavigation: ReactNode;
}

const EditorAudioImportFormats = () => {
	const formats = useAtomValue(EditorAudioFormatsAtom);
	const translator = useTranslator();
	if (AsyncResult.isFailure(formats) && Option.isNone(readExactCauseFailureFn(formats.cause)))
		throw formats.cause;
	return (
		<p
			className="mb-3 text-xs text-muted"
			data-ui="EditorAudioImportFormats"
		>
			{match(formats)
				.with(
					{
						_tag: "Success",
					},
					({ value }) =>
						value.length === 0 ? (
							translator.textFn("No tested audio format decoded successfully here.")
						) : (
							<>
								{translator.textFn("Verified here:")} {value.join(", ")}.{" "}
								{translator.textFn("Support can vary by file and codec profile.")}
							</>
						),
				)
				.with(
					{
						_tag: "Failure",
					},
					() =>
						translator.textFn(
							"Audio format check unavailable. You can still try importing a file.",
						),
				)
				.with(
					{
						_tag: "Initial",
					},
					() => translator.textFn("Checking audio formats supported here…"),
				)
				.exhaustive()}
		</p>
	);
};

/** Renders the shared Music/SFX library, import controls and lazy preview rows. */
export const EditorAudioResourceManager = ({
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
}: EditorAudioResourceManagerProps) => {
	const studioEntry = useStudioEntry();

	const { selectedRowRef, dragStartFn, dragEndFn } = useEditorAudioResourceListController({
		revealedResource,
		resources,
		onResourceDragStartFn,
		onResourceDragEndFn,
	});
	const project = useEditorProject();
	const translator = useTranslator();
	const music = controller.type === "music";
	const Icon = music ? Music2 : AudioLines;
	const title = music ? translator.textFn("Music") : translator.textFn("SFX");
	const emptyDescription = music
		? translator.textFn("Import audio files to create the project music library.")
		: translator.textFn("Import audio files to create the project sound effects library.");
	const emptyTitle = music
		? translator.textFn("No music yet")
		: translator.textFn("No sound effects yet");
	const noMatchTitle = music
		? translator.textFn("No matching music")
		: translator.textFn("No matching sound effects");
	const dataUiPrefix = music ? "EditorMusic" : "EditorSfx";
	const importCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorResourceFiles)),
	);
	const error = controller.importError ?? extraError ?? controller.playbackError;
	const errorMessage = match(error)
		.with(undefined, () => undefined)
		.with(P.instanceOf(Error), (error) => error.message)
		.otherwise((error) => String(error));
	const importButton =
		importCapability?.types.includes(controller.type) !== true ? null : (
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
		<EditorSectionPage
			contentMode="viewport"
			header={
				<header className="flex min-w-0 items-center gap-2">
					<EditorHistoryBackButton
						from={studioEntry}
						params={{
							projectId: project.projectId,
						}}
						to="./editor/items/list"
					/>
					<SearchInput
						value={controller.query}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-editor-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui={`${dataUiPrefix}Search`}
						placeholder={`${music ? translator.textFn("Search music…") : translator.textFn("Search SFX…")} (${controller.totalResourceCount})`}
						onValueChangeFn={controller.setQueryFn}
					/>
					<label className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-control-border bg-[var(--ak-editor-background)] px-3 text-sm text-muted">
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
				</header>
			}
			secondaryNavigation={
				<EditorSectionBar
					actions={secondaryActions}
					help={
						<EditorPageHelp
							content={music ? <Mx label="Music help" /> : <Mx label="SFX help" />}
							title={title}
						/>
					}
				>
					{secondaryNavigation}
				</EditorSectionBar>
			}
		>
			<div
				className="flex h-full min-h-0 min-w-0"
				data-ui={`${dataUiPrefix}Manager`}
			>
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
				<div
					className="h-full min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 pb-[50dvh]"
					data-ui={`${dataUiPrefix}Scroll`}
				>
					{importCapability?.types.includes(controller.type) === true ? (
						<EditorAudioImportFormats />
					) : null}
					{errorMessage === undefined ? null : (
						<p
							className="mb-3 rounded-xl border border-error-border bg-error-surface p-3 text-sm text-error-foreground"
							data-ui={`${dataUiPrefix}Error`}
						>
							{errorMessage}
						</p>
					)}
					{resources.length === 0 ? (
						<Status
							action={importButton}
							dataUi={`${dataUiPrefix}Empty`}
							description={
								controller.totalResourceCount === 0
									? emptyDescription
									: translator.textFn("No audio matches the current filters.")
							}
							icon={Icon}
							size="large"
							title={controller.totalResourceCount === 0 ? emptyTitle : noMatchTitle}
							variant="flat"
						/>
					) : (
						<ul
							className="ak-list grid gap-2"
							data-ui={`${dataUiPrefix}List`}
						>
							{resources.map((resource) => {
								const active = controller.activeResourceUid === resource.uid;
								const playing = active && controller.playing;

								return (
									<li
										className="ak-list-row ak-list-row-interactive grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 overflow-hidden px-4 py-3 data-[ui-selected=true]:outline-2 data-[ui-selected=true]:-outline-offset-2 data-[ui-selected=true]:outline-accent data-[ui-seekable=true]:cursor-pointer [&[draggable=true]]:cursor-grab"
										key={resource.uid}
										ref={
											revealedResource?.id === resource.uid
												? selectedRowRef
												: undefined
										}
										draggable={onResourceDragStartFn !== undefined}
										onDragStart={(event) => dragStartFn(event, resource.uid)}
										onDragEnd={dragEndFn}
										onClick={(event) => {
											if (!music) return;
											const bounds =
												event.currentTarget.getBoundingClientRect();
											controller.seekPlaybackFn(
												resource.uid,
												(event.clientX - bounds.left) / bounds.width,
											);
										}}
										{...readDataUiFn({
											dataUi: `${dataUiPrefix}Row`,
											state: {
												playing,
												selected: revealedResource?.id === resource.uid,
												seekable: music,
												state: active ? "active" : undefined,
											},
										})}
									>
										{active && music ? (
											<div
												className="pointer-events-none absolute inset-y-0 left-0 z-0 bg-[var(--ak-list-row-active-progress-surface)] transition-[width] duration-200 ease-linear"
												data-ui={`${dataUiPrefix}Progress`}
												style={{
													width: `${controller.playbackProgress * 100}%`,
												}}
											/>
										) : null}
										<div className="relative z-10 grid size-10 shrink-0 place-items-center rounded-lg bg-surface-raised text-accent">
											<Icon className="size-5" />
										</div>
										<div className="relative z-10 min-w-0">
											<Link
												from={studioEntry}
												className="block w-fit max-w-full truncate font-semibold hover:underline"
												data-ui={`${dataUiPrefix}DetailLink`}
												draggable={false}
												to={
													music
														? "./music/$resourceUid/$sectionId"
														: "./sfx/$resourceUid/$sectionId"
												}
												params={{
													projectId: project.projectId,
													resourceUid: resource.uid,
													sectionId: "view",
												}}
												onClick={(event) => event.stopPropagation()}
											>
												{resource.title}
											</Link>
											<p className="truncate text-xs text-muted">
												{resource.uid} · {formatByteSizeFn(resource.size)}
											</p>
										</div>
										<div className="relative z-10 flex items-center gap-3">
											{renderResourceActionFn?.(resource)}
											<LinkButton
												data-action={`${playing ? "pause" : "play"} audio ${resource.uid}`}
												className="grid size-10 shrink-0 place-items-center text-foreground"
												data-ui={`${dataUiPrefix}Playback`}
												onClick={(event) => {
													event.stopPropagation();
													controller.togglePlaybackFn(resource.uid);
												}}
											>
												{playing ? (
													<Pause className="size-4" />
												) : (
													<Play className="size-4" />
												)}
											</LinkButton>
											{music ? null : (
												<LinkButtonLink
													data-action={`delete sfx ${resource.uid}`}
													from={studioEntry}
													className="grid size-10 shrink-0 place-items-center"
													data-ui="EditorSfxDeleteLink"
													title={translator.textFn("Delete")}
													draggable={false}
													to="./sfx/$resourceUid/$sectionId"
													params={{
														projectId: project.projectId,
														resourceUid: resource.uid,
														sectionId: "delete",
													}}
													onClick={(event) => event.stopPropagation()}
												>
													<Trash2 className="size-4" />
												</LinkButtonLink>
											)}
										</div>
									</li>
								);
							})}
						</ul>
					)}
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
		</EditorSectionPage>
	);
};
