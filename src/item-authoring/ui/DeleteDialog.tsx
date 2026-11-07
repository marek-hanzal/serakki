import { StudioDeleteDialog } from "~/authoring-shell/ui/StudioDeleteDialog";
import { Scrollable } from "~/ui/ui/Scrollable";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";

const readItemTitleFn = (project: ProjectPayloadSchema.Type, itemUid: string) =>
	project.config.itemById.get(itemUid)?.title || itemUid;

const ForceDeleteImpactList = ({
	impact,
	project,
}: {
	readonly impact: forceDeleteFx.Impact;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const entries: string[] = [];
	for (const { title, count } of impact.removedSpaceEntries)
		entries.push(`Remove ${count} entries · Space ${title}`);
	for (const { ownerItemUid, ruleNumber } of impact.removedInteractionRules)
		entries.push(
			`Remove interaction rule ${ruleNumber} from ${readItemTitleFn(project, ownerItemUid)}`,
		);
	for (const { ownerItemUid, ruleNumber, branch } of impact.removedInteractionBranches)
		entries.push(
			`Remove ${branch === "dragged" ? "Dragged" : "Target"} Outputs from interaction rule ${ruleNumber} on ${readItemTitleFn(project, ownerItemUid)}`,
		);
	for (const { ownerItemUid, title } of impact.removedLines)
		entries.push(
			`Remove Line “${title}” and its uses from ${readItemTitleFn(project, ownerItemUid)}`,
		);
	for (const { ownerItemUid, title } of impact.removedReactions)
		entries.push(`Remove Reaction “${title}” from ${readItemTitleFn(project, ownerItemUid)}`);
	for (const ownerItemUid of impact.clearedIntervalOutputs)
		entries.push(`Clear Interval Outputs on ${readItemTitleFn(project, ownerItemUid)}`);

	return (
		<div className="mt-4 rounded-xl border border-line bg-surface/70 p-4">
			<p className="text-sm font-semibold">This will also:</p>
			<Scrollable
				as="ul"
				className="mt-2 grid max-h-52 list-disc gap-1.5 pl-5 text-sm leading-5 text-muted"
			>
				{entries.map((entry, index) => (
					<li key={`${entry}:${index}`}>{entry}</li>
				))}
			</Scrollable>
		</div>
	);
};

export const DeleteDialog = ({
	error,
	force,
	impact,
	item,
	pending,
	project,
	onCancelFn,
	onConfirmFn,
}: {
	readonly error: unknown;
	readonly force: boolean;
	readonly impact: forceDeleteFx.Impact;
	readonly item: ItemSchema.Type;
	readonly pending: boolean;
	readonly project: ProjectPayloadSchema.Type;
	readonly onCancelFn: () => void;
	readonly onConfirmFn: () => void;
}) => (
	<StudioDeleteDialog
		actionName="item"
		confirmDataUi="StudioItemDeleteConfirm"
		confirmLabel={force ? "Force delete" : "Delete"}
		dataUi="StudioItemDeleteDialog"
		error={error}
		force={force}
		name={item.title || item.uid}
		onCancelFn={onCancelFn}
		onConfirmFn={onConfirmFn}
		pending={pending}
		title={force ? "Force delete item?" : "Delete item?"}
		warning={
			<>
				<strong>This cannot be undone.</strong>
				{force ? <p>Force delete removes every use listed above.</p> : null}
			</>
		}
	>
		{force ? (
			<ForceDeleteImpactList
				impact={impact}
				project={project}
			/>
		) : null}
		<div className="mt-2 text-sm text-muted">
			<Markdown>
				Artwork files stay in the project. Remove unused entries separately in **Artwork**.
			</Markdown>
		</div>
	</StudioDeleteDialog>
);
