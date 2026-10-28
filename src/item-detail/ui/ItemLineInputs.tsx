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
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Scrollable } from "~/ui/ui/Scrollable";

/** Center each newly opened exact recipe once; later live slot changes retain the player's scroll. */
const ItemLineInputStrip = ({
	ownerItemId,
	lineUid,
	ruleDisabled,
	children,
}: {
	readonly ownerItemId?: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly ruleDisabled: boolean;
	readonly children: ReactNode;
}) => {
	const viewportRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const viewport = viewportRef.current;
		if (viewport === null) return;
		viewport.scrollLeft = Math.max(0, (viewport.scrollWidth - viewport.clientWidth) / 2);
		const wheelFn = (event: WheelEvent) => {
			if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
			const before = viewport.scrollLeft;
			viewport.scrollLeft += event.deltaY;
			if (viewport.scrollLeft !== before) event.preventDefault();
		};
		viewport.addEventListener("wheel", wheelFn, {
			passive: false,
		});
		return () => viewport.removeEventListener("wheel", wheelFn);
	}, [
		ownerItemId,
		lineUid,
	]);
	return (
		<Scrollable
			ref={viewportRef}
			axis="horizontal"
			fade="both"
			className="w-full px-3 pt-1 pb-3"
			{...readDataUiFn({
				dataUi: "ItemLineInputStrip",
				state: {
					cursor: ruleDisabled ? "not-allowed" : undefined,
				},
			})}
		>
			{children}
		</Scrollable>
	);
};

const ItemLineInputBadge = ({
	input,
	full,
	distanceLabel,
	ruleDisabled,
}: {
	readonly input: Pick<
		readItemLineInputsFx.Input,
		"filled" | "quantity" | "availableQuantity" | "committed"
	>;
	readonly full: boolean;
	readonly distanceLabel?: string;
	readonly ruleDisabled: boolean;
}) => {
	if (ruleDisabled && distanceLabel === undefined) return null;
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
			() => <Check className="size-4" />,
		)
		.with(
			{
				unavailable: true,
			},
			() => <X className="size-4" />,
		)
		.otherwise(() => amount);
	return (
		<span
			className="pointer-events-none absolute right-0 bottom-0 z-30 flex w-max max-w-full min-w-12 items-center justify-center gap-0.5 rounded-full border-y border-accent-contrast/40 border-t-secondary-border bg-accent px-1.5 py-1.5 text-xs leading-4 font-semibold text-foreground shadow-lg text-shadow-input-badge"
			data-ui="ItemLineInputBadge"
		>
			{ruleDisabled ? null : (
				<span className="inline-flex shrink-0 items-center">{indicator}</span>
			)}
			{distanceLabel === undefined ? null : (
				<>
					{ruleDisabled ? null : <span className="shrink-0">·</span>}
					<span className="min-w-0 leading-tight break-words">{distanceLabel}</span>
				</>
			)}
		</span>
	);
};

interface ItemLineInputsProps extends useItemLineInputs.Props {
	readonly compact?: boolean;
	readonly layout?: "wrap" | "strip";
	readonly disabled: boolean;
	readonly ruleDisabled: boolean;
}

/** Shared input thumbnails; unit payers stay in place while material slots support delivery and withdrawal. */
export const ItemLineInputs = ({
	ownerItemId,
	line,
	compact = false,
	layout = "wrap",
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
	const content = (
		<div
			className="group/line-inputs flex flex-wrap items-center gap-3.5 data-[ui-layout=wrap]:data-[ui-compact=true]:w-full data-[ui-layout=strip]:w-max data-[ui-layout=strip]:min-w-full data-[ui-layout=strip]:flex-nowrap data-[ui-layout=strip]:justify-center"
			{...readDataUiFn({
				dataUi: "ItemLineInputs",
				state: {
					compact,
					layout,
					cursor: ruleDisabled ? "not-allowed" : undefined,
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
										intent:
											controller.pending && !ruleDisabled
												? "wait"
												: undefined,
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
							className="relative block cursor-pointer disabled:cursor-default group-data-[ui-layout=strip]/line-inputs:shrink-0"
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
									className="size-[var(--ak-item-detail-line-input-size)] group-data-[ui-compact=true]/line-inputs:size-23 group-data-[ui-compact=true]/line-inputs:group-data-[ui-layout=strip]/line-inputs:size-22"
									sourceUrl={game.getResourceUrlFn(item.artwork.default[0])}
									compositeUrl={
										item.artwork.default[1] === undefined
											? undefined
											: game.getResourceUrlFn(item.artwork.default[1])
									}
								/>
							</span>
							{input.clock !== undefined ? (
								<ItemClockProgress
									className="absolute -top-1 -left-1 z-30 size-6"
									remainingMs={input.clock.remainingMs}
									durationMs={input.clock.durationMs}
								/>
							) : null}
							<ItemLineInputBadge
								input={input}
								full={full}
								ruleDisabled={ruleDisabled}
								distanceLabel={
									showDistance
										? translate(BoardDistancePresentation[input.distance].label)
										: undefined
								}
							/>
						</button>
					</Tooltip>
				);
			})}
		</div>
	);
	return layout === "strip" ? (
		<ItemLineInputStrip
			ownerItemId={ownerItemId}
			lineUid={line.uid}
			ruleDisabled={ruleDisabled}
		>
			{content}
		</ItemLineInputStrip>
	) : (
		content
	);
};
