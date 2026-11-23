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
		readonly ruleDisabled: boolean;
	}
}

const ActionButton = ({
	detail,
	line,
	ownerItemId,
	disabled,
	ruleDisabled,
}: {
	readonly detail: useItemDetailSceneController.Detail;
	readonly line: ProductionLineSchema.Type;
	readonly ownerItemId: RuntimeIdSchema.Type;
	readonly disabled: boolean;
	readonly ruleDisabled: boolean;
}) => {
	const { translateLineFn } = useGamePackTranslation();
	const unavailable =
		disabled ||
		ruleDisabled ||
		!detail.canMake ||
		detail.activeJob !== undefined ||
		detail.projection.actionLine?.playReady !== true;
	const controller = useItemLineMakeController({
		ownerItemId,
		productionUid: line.uid,
		disabled: unavailable,
		exclusive: true,
	});
	return (
		<PrimaryButton
			data-action={`start production ${line.title}`}
			data-ui="ItemActionButton"
			className="min-h-14 w-full gap-3 px-6 py-3 text-xl whitespace-normal"
			disabled={unavailable || controller.pending}
			cursorIntent={controller.pending && !ruleDisabled ? "wait" : undefined}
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
	ruleDisabled,
}: ItemActionControls.Props) => {
	const { translateHintFn } = useGamePackTranslation();
	const actionLine = detail.projection.actionLine;
	const blockingHint = actionLine?.enabled === false ? actionLine.blockingHint : undefined;
	const hint =
		blockingHint === undefined
			? undefined
			: translateHintFn(detail.itemUid, blockingHint.conditionUid, blockingHint.hint);
	if (stale || (line === undefined && hint === undefined)) return null;
	return (
		<div
			className="grid shrink-0 gap-3"
			{...readDataUiFn({
				dataUi: "ItemActionLine",
				state: {
					cursor: ruleDisabled ? "not-allowed" : undefined,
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
					ruleDisabled={ruleDisabled}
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
