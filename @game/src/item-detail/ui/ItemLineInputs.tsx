// long-file: 269 lines; one Line requirements strip: the slot-projection join, readiness badge, tooltip anchor and strip scroll ownership present one Line's inputs.
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { match } from "ts-pattern";
import { Check, X, Tags, Asterisk } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ItemDetailArtwork } from "~/item-detail/ui/ItemDetailArtwork";
import { ItemLineInputTooltip } from "~/item-detail/ui/ItemLineInputTooltip";
import { Tooltip } from "~/primitive/ui/Tooltip";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import type { ItemLineInput } from "~/item-detail/type/ItemLineInput";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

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

interface ItemLineInputsProps {
	readonly ownerItemId: RuntimeIdSchema.Type;
	readonly line: Pick<ProductionLineSchema.Type, "uid" | "input">;
	/** The displayed projection of this exact Line; its slots carry canonical readiness. */
	readonly projected: GameViewSchema.DetailLine | undefined;
	readonly compact?: boolean;
	readonly alignment?: "start" | "center";
	readonly disabled: boolean;
	readonly ruleDisabled: boolean;
}

/** Material requirements expose canonical readiness and paid work in one horizontal strip. */
export const ItemLineInputs = ({
	ownerItemId,
	line,
	projected,
	compact = false,
	alignment = "center",
	disabled: inputDisabled,
	ruleDisabled,
}: ItemLineInputsProps) => {
	const { translate } = useGameTranslation();
	const { translateItemFn } = useGamePackTranslation();

	const game = useGameEngine();
	const disabled = inputDisabled || ruleDisabled;
	const inputs: readonly ItemLineInput[] = (projected?.inputs ?? []).map((input) => {
		const authored = line.input[input.inputIndex];
		if (authored === undefined)
			throw new Error("Detail slot projection does not match its immutable Line definition.");
		return {
			...input,
			selector: authored.query.selector,
			distance: authored.query.distance,
			quantity: authored.quantity,
		};
	});
	const hasInputs = inputs.length > 0;
	const viewportRef = useRef<HTMLDivElement>(null);
	// Each exact recipe owns its initial strip position; live slot changes retain the player's scroll.
	useLayoutEffect(() => {
		const viewport = viewportRef.current;
		if (viewport === null) return;
		viewport.scrollLeft =
			alignment === "center"
				? Math.max(0, (viewport.scrollWidth - viewport.clientWidth) / 2)
				: 0;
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
		line.uid,
		alignment,
		hasInputs,
	]);
	if (!hasInputs) return null;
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
			<div
				className="group/line-inputs flex w-max min-w-full flex-nowrap items-center justify-center gap-3.5 data-[ui-alignment=start]:justify-start"
				{...readDataUiFn({
					dataUi: "ItemLineInputs",
					state: {
						compact,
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
									<span className="grid size-[var(--ak-item-detail-line-input-size)] place-content-center rounded-xl bg-canvas/70 text-accent group-data-[ui-compact=true]/line-inputs:size-22">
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
											materialUid={item.artwork.materialUid}
											className="size-[var(--ak-item-detail-line-input-size)] group-data-[ui-compact=true]/line-inputs:size-22"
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
									<span className="grid size-[var(--ak-item-detail-line-input-size)] place-content-center gap-1 rounded-xl bg-canvas/70 p-2 text-accent group-data-[ui-compact=true]/line-inputs:size-22">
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
								className="relative block shrink-0"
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
											? translate(
													BoardDistancePresentation[input.distance].label,
												)
											: undefined
									}
								/>
							</span>
						</Tooltip>
					);
				})}
			</div>
		</Scrollable>
	);
};
