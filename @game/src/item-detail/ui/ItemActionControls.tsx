import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { LoaderCircle, Play } from "lucide-react";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { useItemLineMakeController } from "~/item-detail/ui/useItemLineMakeController";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";

export namespace ItemActionControls {
	export interface Props extends useItemDetailPresentation.ContentProps {
		readonly line?: ProductionLineSchema.Type;
	}
}

const ActionButton = ({
	detail,
	line,
	ownerItemId,
	disabled,
}: {
	readonly detail: useItemDetailSceneController.Detail;
	readonly line: ProductionLineSchema.Type;
	readonly ownerItemId: RuntimeIdSchema.Type;
	readonly disabled: boolean;
}) => {
	const { translateLineFn } = useGamePackTranslation();
	const unavailable =
		disabled || detail.actionLineDisabled || !detail.canMake || detail.activeJob !== undefined;
	const controller = useItemLineMakeController({
		ownerItemId,
		productionUid: line.uid,
		disabled: unavailable || !detail.actionLinePlayReady,
		exclusive: true,
	});
	return (
		<PrimaryButton
			data-action={`start production ${line.title}`}
			data-ui="ItemActionButton"
			className="min-h-14 w-full gap-3 px-6 py-3 text-xl whitespace-normal"
			disabled={unavailable || !detail.actionLinePlayReady || controller.pending}
			cursorIntent={controller.pending && !detail.actionLineDisabled ? "wait" : undefined}
			onClick={controller.makeFn}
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
}: ItemActionControls.Props) => {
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
					ownerItemId={target.itemId}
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
