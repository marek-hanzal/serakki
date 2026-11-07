import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { LoaderCircle, Play } from "lucide-react";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemSimpleDefaultController } from "~/item-detail/ui/useItemSimpleDefaultController";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";

interface ItemSimpleDefaultControlsProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
	readonly line?: ProductionLineSchema.Type;
}

const SimpleDefaultAction = ({
	detail,
	line,
	ownerItemId,
	disabled,
}: {
	readonly detail: useItemDetailSceneController.Detail;
	readonly line: ProductionLineSchema.Type;
	readonly ownerItemId?: IdSchema.Type;
	readonly disabled: boolean;
}) => {
	const { translateLineFn } = useGamePackTranslation();
	const unavailable =
		disabled ||
		ownerItemId === undefined ||
		detail.defaultLineDisabled ||
		!detail.canMake ||
		detail.activeJob !== undefined;
	const controller = useItemSimpleDefaultController({
		ownerItemId,
		productionUid: line.uid,
		disabled: unavailable,
		ready: detail.defaultLinePlayReady,
	});
	return (
		<PrimaryButton
			data-action={`start production ${line.title}`}
			data-ui="ItemSimpleDefaultAction"
			className="min-h-14 w-full gap-3 px-6 py-3 text-xl whitespace-normal"
			disabled={unavailable || !detail.defaultLinePlayReady || controller.pending}
			cursorIntent={controller.pending && !detail.defaultLineDisabled ? "wait" : undefined}
			onClick={controller.startFn}
		>
			{controller.pending ? (
				<LoaderCircle className="size-5 shrink-0 animate-spin" />
			) : (
				<Play className="size-5 shrink-0 fill-current" />
			)}
			{translateLineFn(line.uid, "title", line.title)}
		</PrimaryButton>
	);
};

/** Simple presentations share one start action and the winning rule's explanation. */
export const ItemSimpleDefaultControls = ({
	detail,
	line,
	disabled,
	stale,
	target,
}: ItemSimpleDefaultControlsProps) => {
	const { translateHintFn } = useGamePackTranslation();
	const hint =
		detail.defaultLineDisabled &&
		detail.defaultLine !== undefined &&
		detail.defaultLineBlockingHint !== undefined
			? translateHintFn(
					detail.itemUid,
					detail.defaultLineBlockingHint.conditionUid,
					detail.defaultLineBlockingHint.hint,
				)
			: undefined;
	if (stale || (line === undefined && hint === undefined)) return null;
	return (
		<div
			className="grid shrink-0 gap-3"
			{...readDataUiFn({
				dataUi: "ItemSimpleDefaultLine",
				state: {
					cursor: detail.defaultLineDisabled ? "not-allowed" : undefined,
				},
			})}
			data-line-uid={line?.uid}
		>
			{line === undefined ? null : (
				<SimpleDefaultAction
					detail={detail}
					line={line}
					ownerItemId={target.kind === "runtime" ? target.itemId : undefined}
					disabled={disabled}
				/>
			)}
			{hint === undefined ? null : (
				<p
					className="border-t border-line pt-4 text-sm whitespace-pre-wrap text-muted"
					data-ui="ItemSimpleDefaultBlockingHint"
				>
					{hint}
				</p>
			)}
		</div>
	);
};
