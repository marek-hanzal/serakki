import { StudioDeleteSection } from "~/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~/authoring-shell/ui/StudioReferenceRow";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { readSpaceDeleteBlockerLocationFn } from "~/space-authoring/fn/readSpaceDeleteBlockerLocationFn";
import { SpaceSectionOptions } from "~/space-authoring/constant/SpaceSectionOptions";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { Markdown } from "~/ui/ui/Markdown";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ListMusic, Map as MapIcon, Save, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { match, P } from "ts-pattern";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { StudioAudioResourceManager } from "~/audio-authoring/ui/StudioAudioResourceManager";
import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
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
import { readPlaylistDeleteBlockersFn } from "~/music-authoring/fn/readPlaylistDeleteBlockersFn";
import { readSectionForPathFn } from "~/item-authoring/fn/readSectionForPathFn";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioDiscardShortcut } from "~/studio-control/ui/useStudioDiscardShortcut";
import { useStudioSaveShortcut } from "~/studio-control/ui/useStudioSaveShortcut";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Tooltip } from "~/ui/ui/Tooltip";

const PlaylistReferenceLink = ({
	path,
	message,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly message: string;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const item = typeof path[1] === "string" ? project.config.itemById.get(path[1]) : undefined;
	if (item === undefined) {
		const target = readSpaceDeleteBlockerLocationFn({
			config: project.config,
			path,
		});
		if (target?.kind !== "space")
			return (
				<StudioReferenceRow
					dataUi="StudioPlaylistDeleteBlocker"
					title="Project"
					detail={message}
				/>
			);
		return (
			<StudioReferenceRow
				dataUi="StudioPlaylistDeleteBlocker"
				title={`${target.space.title} · ${SpaceSectionOptions.find(({ value }) => value === target.sectionId)?.label ?? "Space"}`}
				detail={target.location}
				leading={<MapIcon className="size-5 text-accent" />}
				link={{
					"data-action": `edit playlist reference ${target.space.uid} ${target.sectionId}`,
					from: studioEntry,
					to: "./spaces/$spaceUid/form/$sectionId",
					params: {
						projectId: project.projectId,
						spaceUid: target.space.uid,
						sectionId: target.sectionId,
					},
					search: {
						lineUid: target.lineUid,
						reactionUid: target.reactionUid,
						outcomeSet: target.outcomeSet,
						outcomeRoll: target.outcomeRoll,
						outcomeIndex: target.outcomeIndex,
					},
				}}
			/>
		);
	}
	const suffix = path.slice(2);
	const sectionId = readSectionForPathFn(suffix, item);
	const production =
		suffix[0] === "production" && suffix[1] === "lines" && typeof suffix[2] === "number"
			? item.production?.lines[suffix[2]]
			: undefined;
	const line =
		production ??
		match(suffix)
			.with(
				[
					"reactions",
					P.number,
					"lines",
					P.number,
					...P.array(),
				],
				([, reactionIndex, , index]) => {
					const reaction = item.reactions?.[reactionIndex];
					return reaction?.type === "sequence" ? undefined : reaction?.lines[index];
				},
			)
			.with(
				[
					P.union("interval", "lifetime"),
					"lines",
					P.number,
					...P.array(),
				],
				([kind, , index]) => readTimerLinesFn(item, kind)?.[index],
			)
			.with(
				[
					"interactions",
					P.number,
					P.union("dragged", "receiver"),
					P.number,
					...P.array(),
				],
				([, interactionIndex, branch, index]) =>
					readInteractionLinesFn(item.interactions?.[interactionIndex]?.[branch])[index],
			)
			.otherwise(() => undefined);
	const tablePosition = suffix.indexOf("outcome");
	const setsPosition = suffix.indexOf("sets");
	const implicitSet = tablePosition < 0 ? undefined : 0;
	const outcomeSet = setsPosition >= 0 ? suffix[setsPosition + 1] : implicitSet;
	const outcomeRoll = suffix[suffix.indexOf("roll") + 1];
	const outcomeIndex = suffix[suffix.lastIndexOf("outcome") + 1];
	return (
		<StudioReferenceRow
			dataUi="StudioPlaylistDeleteBlocker"
			title={`${item.title} · ${readSectionsFn("form").find(({ id }) => id === sectionId)?.label ?? "Item"}`}
			detail={`${line?.title ?? "Outcome"}${typeof outcomeIndex === "number" ? ` · Outcome ${outcomeIndex + 1}` : ""}`}
			leading={
				<StudioItemThumbnail
					materialUid={item.artwork.materialUid}
					size="sm"
				/>
			}
			link={{
				"data-action": `edit playlist reference ${item.uid} ${sectionId}`,
				from: studioEntry,
				to: "./items/$itemUid/form/$sectionId",
				params: {
					projectId: project.projectId,
					itemUid: item.uid,
					sectionId,
				},
				search: {
					lineUid: line?.uid,
					productionUid: production?.uid,
					reactionUid:
						suffix[0] === "reactions" && typeof suffix[1] === "number"
							? item.reactions?.[suffix[1]]?.uid
							: undefined,
					outcomeSet: typeof outcomeSet === "number" ? outcomeSet : undefined,
					outcomeRoll: typeof outcomeRoll === "number" ? outcomeRoll : undefined,
					outcomeIndex: typeof outcomeIndex === "number" ? outcomeIndex : undefined,
					interaction:
						suffix[0] === "interactions" && typeof suffix[1] === "number"
							? suffix[1]
							: undefined,
					interactionBranch: match(suffix)
						.with(
							[
								"interactions",
								P.number,
								P.select(P.union("dragged", "receiver")),
								"outcome",
								...P.array(),
							],
							(branch) => branch,
						)
						.otherwise(() => undefined),
				},
			}}
		/>
	);
};

/** Named playlist drafts use the same complete audio-library surface as Music. */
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
		const [view, setViewFn] = useState<
			useStudioMusicManagerController.View | "detail" | "delete"
		>("detail");
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		const blockers = useMemo(
			() => readPlaylistDeleteBlockersFn(project.config, controller.playlistUid),
			[
				project.config,
				controller.playlistUid,
			],
		);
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
						contentMode={view === "delete" ? "viewport" : "scroll"}
						formLayout={view !== "delete"}
						headerTitle={
							<StudioSectionTitle
								section="Playlist"
								name={props.playlist?.title ?? "New"}
							/>
						}
						heading={
							view === "detail" || view === "delete" ? null : (
								<StudioFormSectionDivider
									title={match(view)
										.with("playlist", () => "Playlist tracks")
										.with("unused", () => "Unused tracks")
										.otherwise(() => "All tracks")}
								/>
							)
						}
						controller={audio}
						resources={resources}
						importEnabled={false}
						emptyDescription="Import songs in Tracks, then return here to select them."
						backTo="./playlists"
						extraError={controller.error}
						notice={controller.missing ? <StudioDraftUnavailableNotice /> : undefined}
						help={
							<StudioPageHelp
								title="Playlists"
								content={
									<Markdown>
										{
											"Give a group of songs a name and save it as a playlist.\n\n- Import songs in **Tracks**. Playlists select from the existing library.\n- Create a playlist to open **Detail** and enter its name. Return to **Detail** whenever you want to rename it.\n- Use **All**, **Playlist**, or **Unused** and click song rows to add or remove them.\n- **Play** previews a song without changing its selection.\n- **Save** keeps your playlist changes. **Discard** returns to the saved version.\n- Each song can belong to more than one playlist.\n- Open **Delete** to remove a saved playlist. Its songs stay in the track library.\n- **Tracks** selects the initial global playlist. **Playlist** outcomes switch the game's background playlist with a smooth crossfade.\n"
										}
									</Markdown>
								}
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
									Discard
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
									Save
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
										label: "Detail",
										value: "detail",
										shortcut: "i",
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
									...(controller.isNew
										? []
										: [
												{
													label: "Delete",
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
									content={assigned ? "Remove from playlist" : "Add to playlist"}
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
									className="grid w-full min-w-0 gap-6"
									data-ui="StudioPlaylistDetail"
								>
									<StudioFormSectionDivider title="Playlist details" />
									<StudioFormCard>
										<StudioTextControl
											name="playlist-title"
											label="Name"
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
								</div>
							))
							.with("delete", () => (
								<StudioDeleteSection
									dataUi="StudioPlaylistDelete"
									stateDataUi="StudioPlaylistDeleteState"
									entity="playlist"
									blockedCount={blockers.length}
									description={
										blockers.length === 0
											? "The playlist will be removed. Its songs stay in your track library."
											: undefined
									}
									confirmation={{
										name: props.playlist?.title || controller.playlistUid,
										disabled,
										pending: controller.pending,
										onConfirmFn: () => void controller.deleteFn(),
									}}
								>
									{blockers.length === 0
										? undefined
										: blockers.map((blocker) => (
												<PlaylistReferenceLink
													key={JSON.stringify(blocker.path)}
													path={blocker.path}
													message={blocker.message}
												/>
											))}
								</StudioDeleteSection>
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
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
