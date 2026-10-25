import { createClientOnlyFn } from "@tanstack/react-start";
import { ListMusic, Save, ShieldCheck, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { match } from "ts-pattern";
import { StudioAudioResourceManager } from "~/audio-authoring/ui/StudioAudioResourceManager";
import { useStudioAudioResourceManagerController } from "~/audio-authoring/ui/useStudioAudioResourceManagerController";
import { StudioDraftConflictDialog } from "~/authoring-session/ui/StudioDraftConflictDialog";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import type { useStudioMusicManagerController } from "~/music-authoring/ui/useStudioMusicManagerController";
import { useStudioPlaylistFormController } from "~/music-authoring/ui/useStudioPlaylistFormController";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioDiscardShortcut } from "~/studio-control/ui/useStudioDiscardShortcut";
import { useStudioSaveShortcut } from "~/studio-control/ui/useStudioSaveShortcut";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { DangerButton } from "~/ui/ui/DangerButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";
import { Tooltip } from "~/ui/ui/Tooltip";

/** Named playlist drafts use the same complete audio-library surface as Music. */
export const StudioPlaylistForm = createClientOnlyFn(
	(props: useStudioPlaylistFormController.Props) => {
		const project = useStudioProject();
		const translator = useTranslator();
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
		const [view, setViewFn] = useState<
			useStudioMusicManagerController.View | "detail" | "delete"
		>(controller.isNew ? "detail" : "all");
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		const saveEnabled = controller.dirty && controller.canSave && !disabled;
		const discardEnabled = controller.dirty && !controller.pending && navigation.enabled;
		useStudioSaveShortcut({
			saveEnabled,
			saveFn: controller.saveFn,
		});
		useStudioDiscardShortcut({
			discardEnabled,
			discardFn: controller.discardFn,
			// Saved playlists reserve D for the Delete tab; Escape still discards.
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
		const resources = audio.resources.filter(
			({ uid }) =>
				view === "all" ||
				view === "detail" ||
				view === "delete" ||
				(view === "playlist"
					? selected.has(uid)
					: !selected.has(uid) && !usedElsewhere.has(uid)),
		);
		const toggleTrackFn = (resourceUid: string) =>
			controller.setValueFn((current) => ({
				...current,
				tracks: current.tracks.includes(resourceUid)
					? current.tracks.filter((uid) => uid !== resourceUid)
					: [
							...current.tracks,
							resourceUid,
						],
			}));

		return (
			<>
				<div
					className="h-full min-h-0 min-w-0"
					data-ui="StudioPlaylistForm"
				>
					<StudioAudioResourceManager
						controller={audio}
						resources={resources}
						importEnabled={false}
						emptyDescription={translator.textFn(
							"Import songs in Music, then return here to select them.",
						)}
						backTo="./playlists"
						extraError={controller.error}
						notice={controller.missing ? <StudioDraftUnavailableNotice /> : undefined}
						help={
							<StudioPageHelp
								title={translator.textFn("Playlists")}
								content={<Mx label="Playlists help" />}
							/>
						}
						headerActions={
							<>
								<LinkButton
									data-action="discard playlist changes"
									disabled={!discardEnabled}
									onClick={controller.discardFn}
									className="inline-flex h-10 items-center gap-1.5 text-sm"
								>
									<Undo2 className="size-4" />
									{translator.textFn("Discard")}
								</LinkButton>
								<PrimaryButton
									data-action="save playlist"
									data-ui="StudioPlaylistSave"
									disabled={!saveEnabled}
									cursorIntent={controller.pending ? "progress" : undefined}
									onClick={() => void controller.saveFn()}
									className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
								>
									<Save className="size-4" />
									{translator.textFn("Save")}
								</PrimaryButton>
							</>
						}
						secondaryNavigation={
							<StudioSectionShortcutNavigation
								dataUi="StudioPlaylistView"
								enabled={!controller.pending && navigation.enabled}
								onChangeFn={setViewFn}
								value={view}
								options={[
									{
										label: translator.textFn("All"),
										value: "all",
										shortcut: "a",
									},
									{
										label: translator.textFn("Playlist"),
										value: "playlist",
										shortcut: "p",
									},
									{
										label: translator.textFn("Unused"),
										value: "unused",
										shortcut: "u",
									},
									{
										label: translator.textFn("Detail"),
										value: "detail",
										shortcut: "i",
									},
									...(controller.isNew
										? []
										: [
												{
													label: translator.textFn("Delete"),
													value: "delete" as const,
													shortcut: "d",
												},
											]),
								]}
							/>
						}
						selection={{
							disabled,
							toggleFn: toggleTrackFn,
						}}
						renderResourceActionFn={(resource) => {
							const assigned = selected.has(resource.uid);
							return (
								<Tooltip
									content={translator.textFn(
										assigned ? "Remove from playlist" : "Add to playlist",
									)}
									placement="left"
								>
									<LinkButton
										data-action={`toggle playlist track ${resource.uid}`}
										disabled={disabled}
										className="grid size-10 shrink-0 place-items-center text-muted hover:text-muted data-[ui-selected=true]:text-accent data-[ui-selected=true]:hover:text-accent"
										onClick={(event) => {
											event.stopPropagation();
											toggleTrackFn(resource.uid);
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
						{match(view)
							.with("detail", () => (
								<div
									className="mx-auto grid w-3/4 min-w-0 gap-6"
									data-ui="StudioPlaylistDetail"
								>
									<StudioFormSection title={translator.textFn("Detail")}>
										<StudioFormCard>
											<StudioTextControl
												name="playlist-title"
												label={translator.textFn("Name")}
												autoFocus={controller.isNew}
												readOnly={disabled}
												value={controller.value.title}
												onChangeFn={(title) =>
													controller.setValueFn((current) => ({
														...current,
														title,
													}))
												}
											/>
										</StudioFormCard>
									</StudioFormSection>
								</div>
							))
							.with("delete", () => (
								<div
									className="mx-auto grid w-3/4 min-w-0 gap-6"
									data-ui="StudioPlaylistDelete"
								>
									<StudioFormSection title={translator.textFn("Delete playlist")}>
										<Status
											dataUi="StudioPlaylistDeleteState"
											size="large"
											variant="flat"
											icon={ShieldCheck}
											title={translator.textFn(
												"This playlist can be deleted",
											)}
											description={translator.textFn(
												"The playlist will be removed. Its songs stay in your Music library.",
											)}
											action={
												<DangerButton
													data-action="delete playlist"
													disabled={disabled}
													cursorIntent={
														controller.pending ? "progress" : undefined
													}
													onClick={() => void controller.deleteFn()}
												>
													{translator.textFn("Delete")}
												</DangerButton>
											}
										/>
									</StudioFormSection>
								</div>
							))
							.with("all", "playlist", "unused", () => undefined)
							.exhaustive()}
					</StudioAudioResourceManager>
				</div>
				<StudioDraftConflictDialog confirmation={controller.confirmation} />
			</>
		);
	},
);
