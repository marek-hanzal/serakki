import { Scrollable } from "~/ui/ui/Scrollable";
import { ModalStyle } from "~/ui/constant/ModalStyle";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Overlay } from "~/ui/ui/Overlay";
import { Trash2, X } from "lucide-react";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";

import { Button } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";

const DeleteError = ({ error }: { readonly error: unknown }) =>
	error === undefined ? null : (
		<p className="mt-3 rounded-lg border border-error-border bg-error-surface p-3 text-sm text-error-foreground">
			{error instanceof Error ? error.message : String(error)}
		</p>
	);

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
	for (const { title, count } of impact.removedTemplateEntries)
		entries.push(`Remove ${count} entries · Template ${title}`);
	for (const { ownerItemUid, ruleNumber } of impact.removedMergeRules)
		entries.push(
			`Remove merge rule ${ruleNumber} from ${readItemTitleFn(project, ownerItemUid)}`,
		);
	for (const { ownerItemUid, ruleNumber } of impact.removedLifetimeRules)
		entries.push(
			`Remove Lifetime rule ${ruleNumber} from ${readItemTitleFn(project, ownerItemUid)}`,
		);
	for (const { ownerItemUid, title } of impact.removedLines)
		entries.push(
			`Remove production line “${title}” from ${readItemTitleFn(project, ownerItemUid)}`,
		);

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
}) => {
	return (
		<Overlay
			onCloseFn={() => {
				if (!pending) onCancelFn();
			}}
		>
			<div
				className={`${ModalStyle.panel} w-full max-w-2xl p-[var(--ak-modal-padding)]`}
				data-ui="StudioItemDeleteDialog"
			>
				<h2 className="text-lg font-semibold">
					{force ? "Force delete item?" : "Delete item?"}
				</h2>
				<p className="mt-2 text-sm leading-6 text-muted">
					Delete <strong className="text-foreground">{item.title || item.uid}</strong>{" "}
					from the game.
				</p>
				{force ? (
					<Markdown>
						{
							"This Item is still used in your project. Force delete also removes the uses listed here, such as recipe ingredients, results and starting Items."
						}
					</Markdown>
				) : null}
				{force ? (
					<ForceDeleteImpactList
						impact={impact}
						project={project}
					/>
				) : null}
				<div className="mt-2 text-sm text-muted">
					<Markdown>
						Artwork files stay in the project. Remove unused entries separately in
						**Artwork**.
					</Markdown>
				</div>
				<div className="mt-3 grid gap-2 rounded-lg border border-error-border bg-error-surface p-3 text-sm leading-6 text-error-foreground">
					<Markdown>**This cannot be undone.**</Markdown>
					{force ? (
						<Markdown>
							Force delete removes every use listed above. Review the list before you
							continue.
						</Markdown>
					) : null}
				</div>
				<DeleteError error={error} />
				<div className="mt-6 flex items-center justify-between gap-4">
					<LinkButton
						data-action="cancel item deletion"
						className="inline-flex items-center gap-1.5"
						disabled={pending}
						onClick={onCancelFn}
					>
						<X className="size-4" />
						Cancel
					</LinkButton>
					<div className="flex shrink-0 items-center gap-2">
						<Button
							data-action={
								force ? "confirm forced item deletion" : "confirm item deletion"
							}
							className="gap-1.5"
							disabled={pending}
							cursorIntent={pending ? "progress" : undefined}
							data-ui="StudioItemDeleteConfirm"
							onClick={onConfirmFn}
						>
							<Trash2 className="size-4" />
							{force ? "Force delete" : "Delete"}
						</Button>
					</div>
				</div>
			</div>
		</Overlay>
	);
};
