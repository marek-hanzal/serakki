import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { ItemClockProgress } from "~/item-detail/ui/ItemClockProgress";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { match, P } from "ts-pattern";
import { Check, X } from "lucide-react";
import { useItemLineInputController } from "~/item-detail/ui/useItemLineInputController";
import { useItemLineInputs } from "~/item-detail/ui/useItemLineInputs";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readControlCursorSemanticFn } from "~/ui/fn/readControlCursorSemanticFn";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { Tooltip } from "~/ui/ui/Tooltip";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import type { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";

const ItemLineInputAmount = ({
	input,
	full,
}: {
	readonly input: Pick<
		readItemLineInputsFx.Input,
		"filled" | "quantity" | "availableQuantity" | "committed"
	>;
	readonly full: boolean;
}) => {
	const total = input.quantity.max;
	const unavailable =
		input.quantity.min > 0 &&
		input.filled === 0 &&
		input.availableQuantity === 0 &&
		!input.committed;
	const amount = input.filled === 0 ? `×${total ?? "∞"}` : `${input.filled}/${total ?? "∞"}`;
	const indicator = match({
		full,
		unavailable,
	})
		.with(
			{
				full: true,
			},
			() => (
				<Check className="size-7 text-accent group-data-[ui-compact=false]/line-inputs:size-5" />
			),
		)
		.with(
			{
				unavailable: true,
			},
			() => (
				<X className="size-6 text-danger group-data-[ui-compact=false]/line-inputs:size-4.5" />
			),
		)
		.otherwise(() => amount);
	return (
		<span
			className="pointer-events-none absolute right-2.5 bottom-2.5 z-30 grid min-h-8.5 min-w-11 place-items-center rounded-full bg-surface px-2.5 py-0.5 text-xl font-semibold text-foreground shadow-sm group-data-[ui-compact=false]/line-inputs:right-1 group-data-[ui-compact=false]/line-inputs:bottom-1 group-data-[ui-compact=false]/line-inputs:min-h-6 group-data-[ui-compact=false]/line-inputs:min-w-8 group-data-[ui-compact=false]/line-inputs:px-1.5 group-data-[ui-compact=false]/line-inputs:text-sm"
			data-ui="ItemLineInputAmount"
		>
			{indicator}
		</span>
	);
};

interface ItemLineInputsProps extends useItemLineInputs.Props {
	readonly compact?: boolean;
	readonly disabled: boolean;
	readonly ruleDisabled: boolean;
}

/** Shared input thumbnails; unit payers stay in place while material slots support delivery and withdrawal. */
export const ItemLineInputs = ({
	ownerItemId,
	line,
	compact = false,
	disabled: inputDisabled,
	ruleDisabled,
}: ItemLineInputsProps) => {
	const { translate } = useGameTranslation();
	const { translateItemFn } = useGamePackTranslation();

	const game = useGameEngine();
	const disabled = inputDisabled || ruleDisabled;
	const controller = useItemLineInputController({
		ownerItemId,
		lineUid: line.uid,
		disabled,
		defaultOnly: compact,
	});
	const inputs = useItemLineInputs({
		ownerItemId,
		line,
	});
	if (inputs.length === 0) return null;
	return (
		<div
			className="group/line-inputs flex flex-wrap items-center gap-3.5 data-[ui-compact=true]:w-full"
			{...readDataUiFn({
				dataUi: "ItemLineInputs",
				state: {
					compact,
				},
			})}
		>
			{inputs.map((input) => {
				const item = game.config.itemById.get(input.itemUid);
				if (item === undefined)
					throw new ItemNotFoundError({
						itemUid: input.itemUid,
					});
				const total = input.quantity.max;
				const full = total !== undefined && input.filled >= total;
				const actionDisabled =
					disabled || controller.pending || (!input.canWithdraw && !input.canAutofill);
				const showDistance =
					input.type === "materials"
						? input.distance !== "far"
						: input.distance !== "self";
				const colorFraction =
					ruleDisabled || input.committed
						? 1
						: Math.min(1, input.filled / Math.max(1, total ?? input.quantity.min));
				const status = match(input)
					.with(
						{
							committed: true,
							type: "units",
						},
						() => translate("Units already spent for this job."),
					)
					.with(
						{
							committed: true,
						},
						() => translate("In use for this job."),
					)
					.when(
						({ filled, quantity }) => filled >= quantity.min,
						() => translate("Ready for this job."),
					)
					.with(
						{
							filled: P.number.gt(0),
							available: true,
						},
						() => translate("Partly ready. More is available."),
					)
					.with(
						{
							filled: P.number.gt(0),
						},
						() => translate("Partly ready. You'll need to find more."),
					)
					.with(
						{
							available: true,
						},
						() => translate("Available for this job."),
					)
					.otherwise(() => translate("None available right now."));
				return (
					<Tooltip
						key={input.inputIndex}
						disabled={ruleDisabled}
						content={
							<span className="block max-w-64">
								<strong className="block font-bold">
									{translateItemFn(item.uid, "title", item.title)}
								</strong>
								{showDistance ? (
									<span className="block">
										{input.type === "materials"
											? translate("Autofill search · ")
											: null}
										{translate(BoardDistancePresentation[input.distance].label)}
										:{" "}
										{translate(
											BoardDistancePresentation[input.distance].description,
										)}
									</span>
								) : null}
								<span className="block">{status}</span>
								{input.canWithdraw && !disabled ? (
									<span className="block">
										{translate("Right click to take one back.")}
									</span>
								) : null}
								{input.canAutofill && !disabled ? (
									<span className="block">
										{translate("Left click to bring this here.")}
									</span>
								) : null}
								{input.availableQuantity > 0 ? (
									<span className="block">
										{translate("Available:")}{" "}
										<strong className="font-bold">
											{input.availableQuantity}
										</strong>
									</span>
								) : null}
							</span>
						}
					>
						<button
							data-action={`autofill input ${input.inputIndex + 1}`}
							type="button"
							disabled={actionDisabled}
							{...readDataUiFn({
								dataUi: "ItemLineInputControl",
								state: {
									cursor: readControlCursorSemanticFn({
										disabled: actionDisabled,
										intent: controller.pending ? "wait" : undefined,
									}),
								},
							})}
							onClick={() => {
								if (input.canAutofill)
									controller.activateFn(input.inputIndex, "autofill");
							}}
							onContextMenu={(event) => {
								event.preventDefault();
								event.stopPropagation();
								if (input.canWithdraw)
									controller.activateFn(input.inputIndex, "withdraw");
							}}
							className="relative block cursor-pointer disabled:cursor-default"
							data-input-index={input.inputIndex}
						>
							<span
								className="block transition-opacity duration-300 ease-out data-[ui-full=true]:opacity-45 data-[ui-rule-disabled=true]:opacity-45"
								{...readDataUiFn({
									dataUi: "ItemLineInput",
									state: {
										full,
										ruleDisabled,
									},
								})}
							>
								<ItemArtwork
									className="size-[var(--ak-item-detail-line-input-size)] group-data-[ui-compact=true]/line-inputs:size-23"
									sourceUrl={game.getResourceUrlFn(item.artwork.default[0])}
									compositeUrl={
										item.artwork.default[1] === undefined
											? undefined
											: game.getResourceUrlFn(item.artwork.default[1])
									}
									colorFraction={colorFraction}
								/>
							</span>
							{input.clock !== undefined ? (
								<ItemClockProgress
									className="absolute -top-1 -left-1 z-30 size-6"
									remainingMs={input.clock.remainingMs}
									durationMs={input.clock.durationMs}
								/>
							) : null}
							{ruleDisabled ? null : (
								<ItemLineInputAmount
									input={input}
									full={full}
								/>
							)}
							{showDistance ? (
								<span
									className="pointer-events-none absolute -bottom-2 left-1/2 z-30 -translate-x-1/2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-accent-contrast"
									data-ui="ItemLineInputDistance"
								>
									{translate(BoardDistancePresentation[input.distance].label)}
								</span>
							) : null}
						</button>
					</Tooltip>
				);
			})}
		</div>
	);
};
