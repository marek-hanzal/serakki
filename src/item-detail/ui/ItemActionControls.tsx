import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { LoaderCircle, Play } from "lucide-react";
import { match } from "ts-pattern";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemActionController } from "~/item-detail/ui/useItemActionController";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";

interface ItemActionControlsProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
	readonly line?: ProductionLineSchema.Type;
}

const ActionButton = ({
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
		detail.actionLineDisabled ||
		!detail.canMake ||
		detail.activeJob !== undefined;
	const controller = useItemActionController({
		ownerItemId,
		productionUid: line.uid,
		disabled: unavailable,
		ready: detail.actionLinePlayReady,
	});
	return (
		<PrimaryButton
			data-action={`start production ${line.title}`}
			data-ui="ItemActionButton"
			className="min-h-14 w-full gap-3 px-6 py-3 text-xl whitespace-normal"
			disabled={unavailable || !detail.actionLinePlayReady || controller.pending}
			cursorIntent={controller.pending && !detail.actionLineDisabled ? "wait" : undefined}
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

/** Action presents its exact recipe and the winning rule's explanation. */
export const ItemActionControls = ({
	detail,
	line,
	disabled,
	stale,
	target,
}: ItemActionControlsProps) => {
	const { translateHintFn } = useGamePackTranslation();
	const hint =
		detail.actionLineDisabled &&
		detail.actionLine !== undefined &&
		detail.actionLineBlockingHint !== undefined
			? translateHintFn(
					detail.itemUid,
					detail.actionLineBlockingHint.conditionUid,
					detail.actionLineBlockingHint.hint,
				)
			: undefined;
	if (stale || (line === undefined && hint === undefined)) return null;
	return (
		<div
			className="grid shrink-0 gap-3"
			{...readDataUiFn({
				dataUi: "ItemActionLine",
				state: {
					cursor: detail.actionLineDisabled ? "not-allowed" : undefined,
				},
			})}
			data-line-uid={line?.uid}
		>
			{line === undefined ? null : (
				<ActionButton
					detail={detail}
					line={line}
					ownerItemId={match(target)
						.with(
							{
								kind: "runtime",
							},
							(target) => target.itemId,
						)
						.otherwise(() => undefined)}
					disabled={disabled}
				/>
			)}
			{hint === undefined ? null : (
				<p
					className="border-t border-line pt-4 text-sm whitespace-pre-wrap text-muted"
					data-ui="ItemActionBlockingHint"
				>
					{hint}
				</p>
			)}
		</div>
	);
};
