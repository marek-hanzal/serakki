import { Map as MapIcon } from "lucide-react";
import { match } from "ts-pattern";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { readDiagnosticLocationFn } from "~studio/game-config-diagnostic/fn/readDiagnosticLocationFn";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

/** One diagnostic at its current owner, linked to the form section that edits it. */
export const DiagnosticLocationRow = ({
	dataUi,
	diagnostic,
}: {
	readonly dataUi: string;
	readonly diagnostic: GameDiagnosticSchema.Type;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	return match(
		readDiagnosticLocationFn({
			config: project.config,
			path: diagnostic.path,
		}),
	)
		.with(undefined, () => (
			<StudioReferenceRow
				dataUi={dataUi}
				title="Project"
				detail={diagnostic.message}
			/>
		))
		.with(
			{
				kind: "board",
			},
			(target) => (
				<StudioReferenceRow
					dataUi={dataUi}
					title="Project · Board"
					detail={`Space ${target.space}`}
					leading={<MapIcon className="size-5 text-accent" />}
					link={{
						"data-action": "edit starting board",
						from: studioEntry,
						to: "./project/form/$sectionId",
						params: {
							projectId: project.projectId,
							sectionId: "board",
						},
						search: {
							space: target.space,
						},
					}}
				/>
			),
		)
		.with(
			{
				kind: "space",
			},
			({ space, sectionId }) => (
				<StudioReferenceRow
					dataUi={dataUi}
					title={space.title}
					detail={diagnostic.message}
					leading={<MapIcon className="size-5 text-accent" />}
					link={{
						"data-action": `edit space ${sectionId} ${space.uid}`,
						from: studioEntry,
						to: "./spaces/$spaceUid/form/$sectionId",
						params: {
							projectId: project.projectId,
							spaceUid: space.uid,
							sectionId,
						},
					}}
				/>
			),
		)
		.with(
			{
				kind: "item",
			},
			({ item, sectionId, sectionLabel, location, search }) => (
				<StudioReferenceRow
					dataUi={dataUi}
					title={`${item.title || item.uid} · ${sectionLabel}`}
					detail={location}
					leading={
						<StudioItemThumbnail
							materialUid={item.artwork.materialUid}
							size="sm"
						/>
					}
					link={{
						"data-action": `edit item ${item.uid} ${sectionId}`,
						from: studioEntry,
						to: "./items/$itemUid/form/$sectionId",
						params: {
							projectId: project.projectId,
							itemUid: item.uid,
							sectionId,
						},
						search,
					}}
				/>
			),
		)
		.exhaustive();
};
