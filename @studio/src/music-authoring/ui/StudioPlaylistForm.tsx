// long-file: 269 lines; one playlist Edit surface: draft actions and shortcuts, view tabs, track selection and general fields bind one playlist controller inside one audio library whose Back returns a saved playlist to its View.
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ListMusic, Save, Star, StarOff, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { StudioAudioResourceManager } from "~studio/audio-authoring/ui/StudioAudioResourceManager";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioAudioResourceManagerController } from "~studio/audio-authoring/ui/useStudioAudioResourceManagerController";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { PlaylistHelp } from "~studio/music-authoring/ui/PlaylistHelp";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { useStudioPlaylistFormController } from "~studio/music-authoring/ui/useStudioPlaylistFormController";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { useStudioDiscardShortcut } from "~studio/studio-control/ui/useStudioDiscardShortcut";
import { useStudioSaveShortcut } from "~studio/studio-control/ui/useStudioSaveShortcut";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Tooltip } from "~/primitive/ui/Tooltip";

const views = [
	{
		label: "General",
		value: "general",
		shortcut: "g",
	},
	{
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		label: "Playlist",
		value: "playlist",
		shortcut: "p",
	},
	{
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

const trackHeadings = {
	all: "All tracks",
	playlist: "Playlist tracks",
	unused: "Unused tracks",
} as const satisfies Record<Exclude<(typeof views)[number]["value"], "general">, string>;

/**
 * Edits one playlist draft inside the shared audio library. The library owns its page chrome, so
 * Save and Discard follow `StudioFormSectionPage`'s draft rules here instead of its page.
 */
export const StudioPlaylistForm = createClientOnlyFn(
	(props: useStudioPlaylistFormController.Props) => {
		const project = useStudioProject();
		const navigation = useStudioShellNavigation();
		const controller = useStudioPlaylistFormController(props);
		const audio = useStudioAudioResourceManagerController({
			type: "music",
		});
		const selected = useMemo(
			() => new Set(controller.value.tracks),
			[
				controller.value.tracks,
			],
		);
		const [view, setViewFn] = useState<(typeof views)[number]["value"]>("general");
		const locked = controller.pending || !navigation.enabled;
		const disabled = locked || controller.missing;
		const saveEnabled = (controller.isNew || controller.dirty) && controller.canSave && !locked;
		useStudioSaveShortcut({
			saveEnabled,
			saveFn: controller.saveFn,
		});
		useStudioDiscardShortcut({
			discardEnabled: !locked,
			discardFn: controller.discardFn,
			letterEnabled: controller.isNew,
		});
		const usedElsewhere = useMemo(
			() =>
				new Set(
					readGameResourceUsagesFn(project.config)
						.filter(
							(usage) =>
								usage.resourceType === "music" &&
								!(
									usage.path[1] === "playlists" &&
									usage.path[2] === controller.playlistUid
								),
						)
						.map((usage) => usage.resourceUid),
				),
			[
				project.config,
				controller.playlistUid,
			],
		);
		const resources = audio.resources.filter(({ uid }) => {
			switch (view) {
				case "general":
				case "all":
					return true;
				case "playlist":
					return selected.has(uid);
				case "unused":
					return !selected.has(uid) && !usedElsewhere.has(uid);
				default:
					return view satisfies never;
			}
		});

		return (
			<>
				<div
					className="h-full min-h-0 min-w-0"
					data-ui="StudioPlaylistForm"
				>
					<StudioAudioResourceManager
						formLayout
						headerTitle={
							<StudioSectionTitle
								section="Playlist"
								name={props.playlist?.title ?? "New"}
							/>
						}
						heading={
							view === "general" ? null : (
								<FormSectionDivider title={trackHeadings[view]} />
							)
						}
						controller={audio}
						resources={resources}
						importEnabled={false}
						emptyDescription="Import songs in Tracks, then return here to select them."
						backTo={
							controller.isNew
								? "/studio/$projectId/playlists"
								: {
										to: "/studio/$projectId/playlists/$playlistUid/detail",
										playlistUid: controller.playlistUid,
									}
						}
						extraError={controller.error}
						notice={controller.missing ? <StudioDraftUnavailableNotice /> : undefined}
						help={<StudioPageHelp {...PlaylistHelp} />}
						headerActions={
							<>
								<LinkButton
									data-action="discard changes"
									disabled={locked}
									cursorIntent={controller.pending ? "progress" : undefined}
									onClick={controller.discardFn}
									className="inline-flex h-10 items-center gap-1.5 text-sm"
								>
									<Undo2 className="size-4" />
									Discard
								</LinkButton>
								<PrimaryButton
									data-action="save changes"
									data-ui="StudioPlaylistSave"
									disabled={!saveEnabled}
									cursorIntent={controller.pending ? "progress" : undefined}
									onClick={() => void controller.saveFn()}
									className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
								>
									<Save className="size-4" />
									Save
								</PrimaryButton>
							</>
						}
						secondaryNavigation={
							<StudioSectionShortcutNavigation
								dataUi="StudioPlaylistView"
								enabled={!locked}
								onChangeFn={setViewFn}
								value={view}
								options={views}
							/>
						}
						selection={{
							disabled,
							toggleFn: controller.toggleTrackFn,
						}}
						renderResourceActionFn={(resource) => {
							const assigned = selected.has(resource.uid);
							return (
								<Tooltip
									content={assigned ? "Remove from playlist" : "Add to playlist"}
									placement="left"
								>
									<LinkButton
										data-action={`toggle playlist track ${resource.uid}`}
										disabled={disabled}
										className="grid size-10 shrink-0 place-items-center text-muted hover:text-muted data-[ui-selected=true]:text-accent data-[ui-selected=true]:hover:text-accent"
										onClick={(event) => {
											event.stopPropagation();
											controller.toggleTrackFn(resource.uid);
										}}
										{...readDataUiFn({
											dataUi: "StudioPlaylistTrack",
											state: {
												selected: assigned,
											},
										})}
									>
										<ListMusic className="size-4" />
									</LinkButton>
								</Tooltip>
							);
						}}
					>
						{view === "general" ? (
							<div
								className="grid w-full min-w-0 gap-6"
								data-ui="StudioPlaylistGeneral"
							>
								<FormSectionDivider title="Playlist details" />
								<StudioFormCard>
									<StudioTextControl
										name="playlist-title"
										label="Name"
										readOnly={disabled}
										value={controller.value.title}
										error={controller.titleError}
										onChangeFn={controller.setTitleFn}
									/>
									<StudioChoiceControl
										label="Default on start"
										disabled={disabled}
										description="Used for new games and launcher playback. Clear it to start in silence; Playlist outcomes can select music later."
										value={controller.value.isDefault ? "yes" : "no"}
										options={[
											{
												value: "yes",
												label: "Yes",
												icon: Star,
												description: "Use this playlist at startup.",
											},
											{
												value: "no",
												label: "No",
												icon: StarOff,
												description:
													"Do not select this playlist at startup.",
											},
										]}
										onChangeFn={(value) =>
											controller.setDefaultFn(value === "yes")
										}
									/>
								</StudioFormCard>
							</div>
						) : undefined}
					</StudioAudioResourceManager>
				</div>
				<StudioDraftConflictDialog confirmation={controller.confirmation} />
			</>
		);
	},
);
