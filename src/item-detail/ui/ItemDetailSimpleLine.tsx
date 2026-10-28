import { LoaderCircle, Play } from "lucide-react";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemSimpleDefaultController } from "~/item-detail/ui/useItemSimpleDefaultController";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";

interface ItemDetailSimpleLineProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
	readonly line?: LineSchema.Type;
}

const SimpleDefaultAction = ({
	detail,
	line,
	ownerItemId,
	disabled,
}: {
	readonly detail: useItemDetailSceneController.Detail;
	readonly line: LineSchema.Type;
	readonly ownerItemId?: IdSchema.Type;
	readonly disabled: boolean;
}) => {
	const { translateLineFn } = useGamePackTranslation();
	const unavailable =
		disabled || ownerItemId === undefined || detail.defaultLineDisabled || !detail.canMake;
	const controller = useItemSimpleDefaultController({
		ownerItemId,
		lineUid: line.uid,
		disabled: unavailable,
		ready: detail.defaultLinePlayReady,
	});
	return (
		<PrimaryButton
			data-action={`start production ${line.title}`}
			data-ui="ItemSimpleDefaultAction"
			className="min-h-14 w-full gap-3 px-6 py-3 text-xl whitespace-normal"
			disabled={unavailable || !detail.defaultLinePlayReady || controller.pending}
			cursorIntent={controller.pending ? "wait" : undefined}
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

/** A Simple recipe needs only its named action below the Item description. */
export const ItemDetailSimpleLine = ({
	detail,
	line,
	disabled,
	stale,
	target,
}: ItemDetailSimpleLineProps) => {
	const { translateHintFn } = useGamePackTranslation();
	const hint =
		detail.defaultLineDisabled &&
		detail.defaultLine !== undefined &&
		detail.defaultLineBlockingHint !== undefined
			? translateHintFn(detail.defaultLine.uid, detail.defaultLineBlockingHint)
			: undefined;
	return (
		<div
			className="grid min-h-full items-center"
			data-ui="ItemDetailSimpleLine"
		>
			<ItemInfo
				detail={detail}
				stale={stale}
				layout="simple"
			>
				{stale || (line === undefined && hint === undefined) ? null : (
					<div
						className="grid shrink-0 gap-3"
						data-ui="ItemSimpleDefaultLine"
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
				)}
			</ItemInfo>
		</div>
	);
};
