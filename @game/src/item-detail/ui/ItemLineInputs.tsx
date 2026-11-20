import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { match } from "ts-pattern";
import { Check, X, Tags, Asterisk } from "lucide-react";
import { useItemLineInputs } from "~/item-detail/ui/useItemLineInputs";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ItemDetailArtwork } from "~/item-detail/ui/ItemDetailArtwork";
import { ItemLineInputStrip } from "~/item-detail/ui/ItemLineInputStrip";
import { ItemLineInputTooltip } from "~/item-detail/ui/ItemLineInputTooltip";
import { Tooltip } from "~/primitive/ui/Tooltip";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import type { ItemLineInput } from "~/item-detail/type/ItemLineInput";

const ItemLineInputBadge = ({
	input,
	full,
	distanceLabel,
	disabled,
}: {
	readonly input: Pick<ItemLineInput, "quantity" | "availableQuantity" | "paid">;
	readonly full: boolean;
	readonly distanceLabel?: string;
	readonly disabled: boolean;
}) => {
	if (disabled) return null;
	const total = input.quantity;
	const unavailable = input.availableQuantity === 0 && !input.paid;
	const amount = (
		<span className="inline-flex h-4 items-baseline justify-center tabular-nums">
			<span className="text-[0.6875rem] text-secondary-foreground/75">×</span>
			<span className="text-sm leading-4 font-bold">{total}</span>
		</span>
	);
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
			className="pointer-events-none absolute right-0 bottom-0 z-30 flex w-max max-w-[calc(100%+0.75rem)] min-w-12 items-center justify-center gap-1 rounded-2xl border-y border-accent-contrast/40 border-t-secondary-border bg-secondary-selected/80 bg-[image:var(--ak-item-detail-input-badge-light)] px-3 py-1.5 text-xs leading-4 font-semibold text-foreground shadow-lg text-shadow-input-badge backdrop-blur-xs"
			data-ui="ItemLineInputBadge"
		>
			<span className="inline-flex shrink-0 items-center">{indicator}</span>
			{full || distanceLabel === undefined ? null : (
				<>
					<span className="shrink-0 text-secondary-foreground/45">·</span>
					<span className="min-w-0 text-[0.6875rem] leading-tight font-medium break-words text-secondary-foreground/75">
						{distanceLabel}
					</span>
				</>
			)}
		</span>
	);
};

interface ItemLineInputsProps extends useItemLineInputs.Props {
	readonly compact?: boolean;
	readonly layout?: "wrap" | "strip";
	readonly alignment?: "start" | "center";
	readonly disabled: boolean;
	readonly ruleDisabled: boolean;
}

/** Material requirements expose canonical readiness and paid work. */
export const ItemLineInputs = ({
	ownerItemId,
	line,
	compact = false,
	layout = "wrap",
	alignment = "center",
	disabled: inputDisabled,
	ruleDisabled,
}: ItemLineInputsProps) => {
	const { translate } = useGameTranslation();
	const { translateItemFn } = useGamePackTranslation();

	const game = useGameEngine();
	const disabled = inputDisabled || ruleDisabled;
	const inputs = useItemLineInputs({
		ownerItemId,
		line,
	});
	if (inputs.length === 0) return null;
	const content = (
		<div
			className="group/line-inputs flex flex-wrap items-center gap-3.5 data-[ui-layout=wrap]:data-[ui-compact=true]:w-full data-[ui-layout=strip]:w-max data-[ui-layout=strip]:min-w-full data-[ui-layout=strip]:flex-nowrap data-[ui-layout=strip]:justify-center data-[ui-layout=strip]:data-[ui-alignment=start]:justify-start"
			{...readDataUiFn({
				dataUi: "ItemLineInputs",
				state: {
					compact,
					layout,
					alignment,
					cursor: ruleDisabled ? "not-allowed" : undefined,
				},
			})}
		>
			{inputs.map((input) => {
				const selection = match(input.selector)
					.with(
						{
							type: "any",
						},
						() => ({
							title: translate("Any Item"),
							artwork: (
								<span className="grid size-[var(--ak-item-detail-line-input-size)] place-content-center rounded-xl bg-canvas/70 text-accent group-data-[ui-compact=true]/line-inputs:size-23 group-data-[ui-compact=true]/line-inputs:group-data-[ui-layout=strip]/line-inputs:size-22">
									<Asterisk className="size-9" />
								</span>
							),
						}),
					)
					.with(
						{
							type: "item",
						},
						({ itemUid }) => {
							const item = game.config.itemById.get(itemUid);
							if (item === undefined)
								throw new ItemNotFoundError({
									itemUid,
								});
							return {
								title: translateItemFn(item.uid, "title", item.title),
								artwork: (
									<ItemDetailArtwork
										itemUid={itemUid}
										className="size-[var(--ak-item-detail-line-input-size)] group-data-[ui-compact=true]/line-inputs:size-23 group-data-[ui-compact=true]/line-inputs:group-data-[ui-layout=strip]/line-inputs:size-22"
									/>
								),
							};
						},
					)
					.with(
						{
							type: "group",
						},
						({ groupUid }) => ({
							title: `${translate("Group")}: ${game.config.groups.find(({ uid }) => uid === groupUid)?.title ?? ""}`,
							artwork: (
								<span className="grid size-[var(--ak-item-detail-line-input-size)] place-content-center gap-1 rounded-xl bg-canvas/70 p-2 text-accent group-data-[ui-compact=true]/line-inputs:size-23 group-data-[ui-compact=true]/line-inputs:group-data-[ui-layout=strip]/line-inputs:size-22">
									<Tags className="mx-auto size-9" />
									<span className="line-clamp-2 text-xs font-semibold text-foreground">
										{game.config.groups.find(({ uid }) => uid === groupUid)
											?.title ?? ""}
									</span>
								</span>
							),
						}),
					)
					.exhaustive();

				const full = input.paid || input.ready === true;
				const showDistance = input.distance !== "far";
				return (
					<Tooltip
						key={input.inputIndex}
						disabled={ruleDisabled}
						contentClassName="w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-b-2 border-overlay/70 bg-surface-raised p-4 [box-shadow:var(--ak-item-detail-input-tooltip-shadow)]"
						content={
							<ItemLineInputTooltip
								input={input}
								title={selection.title}
							/>
						}
					>
						<span
							data-ui="ItemLineInputControl"
							className="relative block group-data-[ui-layout=strip]/line-inputs:shrink-0"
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
								{selection.artwork}
							</span>
							<ItemLineInputBadge
								input={input}
								full={full}
								disabled={disabled}
								distanceLabel={
									showDistance
										? translate(BoardDistancePresentation[input.distance].label)
										: undefined
								}
							/>
						</span>
					</Tooltip>
				);
			})}
		</div>
	);
	return layout === "strip" ? (
		<ItemLineInputStrip
			ownerItemId={ownerItemId}
			productionUid={line.uid}
			ruleDisabled={ruleDisabled}
			alignment={alignment}
		>
			{content}
		</ItemLineInputStrip>
	) : (
		content
	);
};
