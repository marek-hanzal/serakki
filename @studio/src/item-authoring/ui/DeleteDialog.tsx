import { StudioDeleteDialog } from "~studio/authoring-shell/ui/StudioDeleteDialog";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { Markdown } from "~/primitive/ui/Markdown";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

export const DeleteDialog = ({
	error,
	force,
	impact,
	item,
	pending,
	refusal,
	onCancelFn,
	onConfirmFn,
}: {
	readonly error: unknown;
	readonly force: boolean;
	readonly impact: readonly string[];
	readonly item: ItemSchema.Type;
	readonly pending: boolean;
	readonly refusal: string | undefined;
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
		name={item.title || String(item.uid)}
		onCancelFn={onCancelFn}
		onConfirmFn={onConfirmFn}
		pending={pending}
		refusal={refusal}
		title={force ? "Force delete item?" : "Delete item?"}
		warning={
			<>
				<strong>This cannot be undone.</strong>
				{force ? <p>Force delete removes every use listed above.</p> : null}
			</>
		}
	>
		{force ? (
			<div className="mt-4 rounded-xl border border-line bg-surface/70 p-4">
				<p className="text-sm font-semibold">This will also:</p>
				<Scrollable
					as="ul"
					className="mt-2 grid max-h-52 list-disc gap-1.5 pl-5 text-sm leading-5 text-muted"
				>
					{impact.map((entry, index) => (
						<li key={`${entry}:${index}`}>{entry}</li>
					))}
				</Scrollable>
			</div>
		) : null}
		<div className="mt-2 text-sm text-muted">
			<Markdown>
				Artwork files stay in the project. Remove unused entries separately in **Artwork**.
			</Markdown>
		</div>
	</StudioDeleteDialog>
);
