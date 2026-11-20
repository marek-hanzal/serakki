import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { readSectionForPathFn } from "~studio/item-authoring/fn/readSectionForPathFn";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

/** Lists each authored Counter reference as its owner Item and the exact section that authors it. */
export const StudioCounterReferences = ({
	references,
}: {
	readonly references: GameDiagnosticsSchema.Type;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	return references.map((reference, index) => {
		const key = `${reference.path.join(".")}:${index}`;
		const owner =
			reference.path[0] === "items"
				? project.config.itemById.get(Number(reference.path[1]))
				: undefined;
		if (owner === undefined)
			return (
				<StudioReferenceRow
					key={key}
					title={reference.path.join(".")}
				/>
			);
		const ownerPath = reference.path.slice(2);
		const sectionId = readSectionForPathFn(ownerPath, owner);
		const conditionIndex = ownerPath[1];
		const conditionUid =
			sectionId === "conditions" && typeof conditionIndex === "number"
				? owner.conditions[conditionIndex]?.uid
				: undefined;
		const sectionLabel =
			sectionId === "conditions"
				? "Conditions"
				: (readSectionsFn().find(({ id }) => id === sectionId)?.label ?? "Item");
		return (
			<StudioReferenceRow
				key={key}
				title={`${owner.title || owner.uid} · ${sectionLabel}`}
				detail={ownerPath.join(".")}
				leading={
					<StudioItemThumbnail
						materialUid={owner.artwork.materialUid}
						size="sm"
					/>
				}
				link={{
					"data-action": `open item ${owner.uid} ${sectionId}`,
					from: studioEntry,
					to: "./items/$itemUid/detail/$sectionId",
					params: {
						projectId: project.projectId,
						itemUid: owner.uid,
						sectionId,
					},
					search: conditionUid === undefined ? undefined : { conditionUid },
				}}
			/>
		);
	});
};
