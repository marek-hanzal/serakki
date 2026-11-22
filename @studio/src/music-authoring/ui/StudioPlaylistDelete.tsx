import type { z } from "zod";
import { useMemo } from "react";
import { match, P } from "ts-pattern";
import type { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { readSectionForPathFn } from "~studio/item-authoring/fn/readSectionForPathFn";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";
import { readPlaylistDeleteBlockersFn } from "~studio/music-authoring/fn/readPlaylistDeleteBlockersFn";
import { useStudioPlaylistFormController } from "~studio/music-authoring/ui/useStudioPlaylistFormController";

const PlaylistReferenceLink = ({
	path,
	message,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly message: string;
}) => {
	const project = useStudioProject();
	const item =
		path[0] === "items" && (typeof path[1] === "string" || typeof path[1] === "number")
			? project.config.itemById.get(Number(path[1]))
			: undefined;
	if (item === undefined)
		return (
			<StudioReferenceRow
				dataUi="StudioPlaylistDeleteBlocker"
				title="Project"
				detail={message}
			/>
		);
	const suffix = path.slice(2);
	const sectionId = readSectionForPathFn(suffix, item);
	const production =
		suffix[0] === "production" && suffix[1] === "lines" && typeof suffix[2] === "number"
			? item.production?.lines[suffix[2]]
			: undefined;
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
			detail={`${production?.title ?? "Outcome"}${typeof outcomeIndex === "number" ? ` · Outcome ${outcomeIndex + 1}` : ""}`}
			leading={
				<StudioItemThumbnail
					materialUid={item.artwork.materialUid}
					size="sm"
				/>
			}
			link={{
				"data-action": `edit playlist reference ${item.uid} ${sectionId}`,
				to: "/studio/$projectId/items/$itemUid/form/$sectionId",
				params: {
					projectId: project.projectId,
					itemUid: item.uid,
					sectionId,
				},
				search: {
					intervalUid: match(suffix)
						.with(
							[
								"interval",
								P.number,
								...P.array(),
							],
							([, index]) => item.interval?.[index]?.uid,
						)
						.otherwise(() => undefined),
					productionUid: production?.uid,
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

/** Deletes the saved playlist from its View; every remaining reference to it blocks the deletion. */
export const StudioPlaylistDelete = ({
	playlistUid,
	playlist,
}: {
	readonly playlistUid: number;
	readonly playlist: z.infer<typeof MusicPlaylistSchema>;
}) => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const controller = useStudioPlaylistFormController({
		playlistUid,
		playlist,
		deleting: true,
	});
	// Preview playback re-renders the View on every progress tick; the reference walk follows config only.
	const blockers = useMemo(
		() => readPlaylistDeleteBlockersFn(project.config, playlistUid),
		[
			project.config,
			playlistUid,
		],
	);
	const disabled = controller.pending || controller.missing || !navigation.enabled;
	return (
		<>
			<StudioDraftConflictDialog confirmation={controller.confirmation} />
			<StudioFormError error={controller.error} />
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
					name: playlist.title || String(playlistUid),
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
		</>
	);
};
