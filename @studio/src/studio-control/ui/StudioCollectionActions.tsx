import { ArrowDown, ArrowUp, CopyPlus, Trash2 } from "lucide-react";
import { StudioIconButton } from "~studio/studio-control/ui/StudioIconButton";

/** The same ordered actions serve selected-entry toolbars and individual collection rows. */
export const StudioCollectionActions = ({
	index,
	count,
	onDuplicateFn,
	onRemoveFn,
	onMoveFn,
	removeAvailable,
}: {
	readonly index: number | undefined;
	readonly count: number;
	readonly onDuplicateFn?: () => void;
	readonly onRemoveFn?: () => void;
	readonly onMoveFn?: (direction: -1 | 1) => void;
	readonly removeAvailable: boolean;
}) => (
	<div
		className="flex shrink-0 items-center empty:hidden"
		data-ui="StudioCollectionActions"
	>
		{onDuplicateFn === undefined ? null : (
			<StudioIconButton
				data-action="duplicate collection entry"
				data-ui="StudioCollectionDuplicate"
				title="Duplicate"
				tabIndex={-1}
				disabled={index === undefined}
				onClick={onDuplicateFn}
			>
				<CopyPlus className="size-4" />
			</StudioIconButton>
		)}
		{onRemoveFn === undefined ? null : (
			<StudioIconButton
				data-action="remove collection entry"
				data-ui="StudioCollectionRemove"
				title="Remove"
				tabIndex={-1}
				disabled={!removeAvailable}
				onClick={onRemoveFn}
			>
				<Trash2 className="size-4" />
			</StudioIconButton>
		)}
		{onMoveFn === undefined ? null : (
			<>
				<StudioIconButton
					data-action="move collection entry up"
					data-ui="StudioCollectionMoveUp"
					title="Move up"
					tabIndex={-1}
					disabled={index === undefined || index === 0}
					onClick={() => onMoveFn(-1)}
				>
					<ArrowUp className="size-4" />
				</StudioIconButton>
				<StudioIconButton
					data-action="move collection entry down"
					data-ui="StudioCollectionMoveDown"
					title="Move down"
					tabIndex={-1}
					disabled={index === undefined || index === count - 1}
					onClick={() => onMoveFn(1)}
				>
					<ArrowDown className="size-4" />
				</StudioIconButton>
			</>
		)}
	</div>
);
