import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { ItemClockProgress } from "~/item-detail/ui/ItemClockProgress";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { match, P } from "ts-pattern";
import {
	Check,
	X,
	CircleCheck,
	CircleDot,
	CircleDashed,
	CircleAlert,
	LockKeyhole,
	LoaderCircle,
	MousePointer2,
	Undo2,
	Scan,
} from "lucide-react";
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

// Player input reach excludes held material; Studio's query descriptions also cover rule queries.
const inputReachDescription = {
	any: "Anywhere on the same board as this item.",
	self: "On the same square as this item.",
	close: "On a neighboring square, including diagonals.",
	"near-close": "One or two squares away, including diagonals.",
	near: "Exactly two squares away, including diagonals.",
	far: "Anywhere else on the same board as this item.",
} satisfies Record<readItemLineInputsFx.Input["distance"], string>;

/** Each exact recipe owns its initial strip position; live slot changes retain the player's scroll. */
const ItemLineInputStrip = ({
	ownerItemId,
	lineUid,
	ruleDisabled,
	alignment,
	children,
}: {
	readonly ownerItemId?: IdSchema.Type;
	readonly lineUid: IdSchema.Type;
	readonly ruleDisabled: boolean;
	readonly alignment: "start" | "center";
	readonly children: ReactNode;
}) => {
	const viewportRef = useRef<HTMLDivElement>(null);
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
		lineUid,
		alignment,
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
	disabled,
}: {
	readonly input: Pick<
		readItemLineInputsFx.Input,
		"filled" | "quantity" | "availableQuantity" | "committed"
	>;
	readonly full: boolean;
	readonly distanceLabel?: string;
	readonly disabled: boolean;
}) => {
	if (disabled) return null;
	const total = input.quantity.max;
	const unavailable =
		input.quantity.min > 0 &&
		input.filled === 0 &&
		input.availableQuantity === 0 &&
		!input.committed;
	const amount = (
		<span className="inline-flex h-4 items-baseline justify-center tabular-nums">
			{input.filled === 0 ? (
				<span className="text-[0.6875rem] text-secondary-foreground/75">×</span>
			) : null}
			<span className="text-sm leading-4 font-bold">
				{input.filled === 0 ? (total ?? "∞") : input.filled}
			</span>
			{input.filled === 0 ? null : (
				<span className="text-[0.6875rem] text-secondary-foreground/75">
					/{total ?? "∞"}
				</span>
			)}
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

const ItemLineInputTooltipHint = ({
	label,
	available,
	icon,
	children,
}: {
	readonly label: string;
	readonly available: boolean;
	readonly icon: ReactNode;
	readonly children: ReactNode;
}) => (
	<div
		className="group/input-hint grid min-h-10 content-start gap-0.5"
		{...readDataUiFn({
			dataUi: "ItemLineInputTooltipHint",
			state: {
				available,
			},
		})}
	>
		<span className="flex items-center gap-1.5 text-[0.6875rem] leading-4 text-muted">
			{icon}
			{label}
		</span>
		<span className="text-xs leading-5 text-subtle group-data-[ui-available=true]/input-hint:text-foreground">
			{children}
		</span>
	</div>
);

/** A fixed reading order keeps state, stock, scope and admitted pointer actions distinct. */
const ItemLineInputTooltip = ({
	input,
	title,
	disabled,
	pending,
}: {
	readonly input: readItemLineInputsFx.Input;
	readonly title: string;
	readonly disabled: boolean;
	readonly pending: boolean;
}) => {
	const { translate } = useGameTranslation();
	const status = match(input)
		.with(
			{
				committed: true,
			},
			() => ({
				kind: "committed",
				icon: LockKeyhole,
				label:
					input.type === "units"
						? translate("Units already spent.")
						: translate("Being used by this recipe."),
			}),
		)
		.when(
			({ filled, quantity }) => filled >= quantity.min,
			() => ({
				kind: "ready",
				icon: CircleCheck,
				label:
					input.type === "materials" && input.quantity.min === 0 && input.filled === 0
						? translate("This ingredient is optional.")
						: translate("Ready for this recipe."),
			}),
		)
		.with(
			{
				filled: P.number.gt(0),
			},
			() => ({
				kind: "partial",
				icon: CircleDashed,
				label: input.available
					? translate("There's more available.")
					: translate("You still need a few more."),
			}),
		)
		.with(
			{
				available: true,
			},
			() => ({
				kind: "available",
				icon: CircleDot,
				label: translate("There's some available."),
			}),
		)
		.otherwise(() => ({
			kind: "missing",
			icon: CircleAlert,
			label:
				input.type === "units"
					? translate("This item can't supply the recipe yet.")
					: translate("You still need this ingredient."),
		}));
	const StatusIcon = status.icon;
	const { max } = input.quantity;
	const required = match(input.quantity)
		.when(
			({ min, max }) => min === max,
			({ min }) => `${min}`,
		)
		.with(
			{
				max: P.number,
			},
			({ min, max }) => `${min}–${max}`,
		)
		.with(
			{
				min: 0,
			},
			() => translate("Optional"),
		)
		.otherwise(({ min }) => `${min}+`);
	const canAutofill = input.canAutofill && !disabled;
	const canWithdraw = input.canWithdraw && !disabled;
	const withdrawHint = match({
		available: canWithdraw,
		committed: input.committed,
		empty: input.filled === 0,
	})
		.with(
			{
				available: true,
			},
			() => translate("Put one back"),
		)
		.with(
			{
				committed: true,
			},
			() => translate("In use"),
		)
		.with(
			{
				empty: true,
			},
			() => translate("Nothing to put back"),
		)
		.otherwise(() => translate("Can't return it yet"));
	return (
		<div
			className="group/input-tooltip grid gap-3"
			{...readDataUiFn({
				dataUi: "ItemLineInputTooltip",
				state: {
					status: status.kind,
				},
			})}
		>
			<div className="grid gap-1.5">
				<strong className="text-sm leading-5 font-semibold text-foreground">{title}</strong>
				<div className="flex items-start gap-2 text-muted">
					<StatusIcon className="mt-0.5 size-4 shrink-0 text-subtle group-data-[ui-status=available]/input-tooltip:text-accent group-data-[ui-status=ready]/input-tooltip:text-success group-data-[ui-status=partial]/input-tooltip:text-warning" />
					<span className="min-w-0 leading-5">{status.label}</span>
				</div>
			</div>
			<div
				className="grid auto-cols-fr grid-flow-col gap-3 border-t border-line/60 pt-3 tabular-nums"
				data-ui="ItemLineInputTooltipQuantities"
			>
				<div className="grid content-start gap-0.5">
					<span className="text-[0.6875rem] leading-4 text-muted">
						{translate(input.type === "units" ? "Items needed" : "Required")}
					</span>
					<strong className="text-base leading-6 font-semibold text-foreground">
						{required}
					</strong>
				</div>
				{input.type === "materials" ? (
					<div className="grid content-start gap-0.5">
						<span className="text-[0.6875rem] leading-4 text-muted">
							{translate("Prepared")}
						</span>
						<strong className="text-base leading-6 font-semibold text-foreground">
							{input.filled}
						</strong>
					</div>
				) : null}
				<div className="grid content-start gap-0.5">
					<span className="text-[0.6875rem] leading-4 text-muted">
						{translate(input.type === "units" ? "Units left" : "Available")}
					</span>
					<strong className="text-base leading-6 font-semibold text-foreground">
						{input.availableQuantity}
					</strong>
				</div>
			</div>
			<div
				className="flex items-start gap-2 border-t border-line/60 pt-3"
				data-ui="ItemLineInputTooltipDistance"
			>
				<Scan className="mt-0.5 size-3.5 shrink-0 text-subtle" />
				<p className="min-w-0 text-[0.6875rem] leading-[1.125rem] text-muted">
					{translate(inputReachDescription[input.distance])}{" "}
					{translate(
						input.type === "materials"
							? "Only items out on the board can be brought over."
							: "Units are spent when the recipe starts.",
					)}
				</p>
			</div>
			{input.type === "materials" ? (
				<div
					className="grid grid-cols-2 gap-3 border-t border-line/60 pt-3"
					data-ui="ItemLineInputTooltipActions"
				>
					{pending ? (
						<div className="col-span-2 flex h-10 items-center gap-2 text-muted">
							<LoaderCircle className="size-3.5 shrink-0 animate-spin" />
							<span className="min-w-0 leading-5">
								{translate("Moving ingredients…")}
							</span>
						</div>
					) : (
						<>
							<ItemLineInputTooltipHint
								label={translate("Left click")}
								available={canAutofill}
								icon={<MousePointer2 className="size-3.5 shrink-0" />}
							>
								{max !== undefined && input.filled >= max
									? translate("Prepared")
									: translate("Bring it here")}
							</ItemLineInputTooltipHint>
							<ItemLineInputTooltipHint
								label={translate("Right click")}
								available={canWithdraw}
								icon={<Undo2 className="size-3.5 shrink-0" />}
							>
								{withdrawHint}
							</ItemLineInputTooltipHint>
						</>
					)}
				</div>
			) : null}
		</div>
	);
};

interface ItemLineInputsProps extends useItemLineInputs.Props {
	readonly compact?: boolean;
	readonly layout?: "wrap" | "strip";
	readonly alignment?: "start" | "center";
	/** Passive unit hints follow recipe availability; material commands retain their own admission. */
	readonly lineActionDisabled: boolean;
	readonly disabled: boolean;
	readonly ruleDisabled: boolean;
}

/** Shared input thumbnails; unit payers stay in place while material slots support delivery and withdrawal. */
export const ItemLineInputs = ({
	ownerItemId,
	line,
	compact = false,
	layout = "wrap",
	alignment = "center",
	lineActionDisabled,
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
				const item = game.config.itemById.get(input.itemUid);
				if (item === undefined)
					throw new ItemNotFoundError({
						itemUid: input.itemUid,
					});
				const baseMaterial = readArtworkMaterialFn({
					materials: game.config.materials,
					uid: item.artwork.default[0],
				});
				const overlayMaterial =
					item.artwork.default[1] === undefined
						? undefined
						: readArtworkMaterialFn({
								materials: game.config.materials,
								uid: item.artwork.default[1],
							});
				if (baseMaterial === undefined)
					throw new ArtworkMaterialNotFoundError({
						materialUid: item.artwork.default[0],
					});
				if (item.artwork.default[1] !== undefined && overlayMaterial === undefined)
					throw new ArtworkMaterialNotFoundError({
						materialUid: item.artwork.default[1],
					});

				const total = input.quantity.max;
				const full = total !== undefined && input.filled >= total;
				const actionDisabled =
					disabled || controller.pending || (!input.canWithdraw && !input.canAutofill);
				const InputControl = input.type === "units" ? "span" : "button";
				const showDistance =
					input.type === "materials"
						? input.distance !== "far"
						: input.distance !== "self";
				return (
					<Tooltip
						key={input.inputIndex}
						disabled={ruleDisabled}
						contentClassName="w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-b-2 border-overlay/70 bg-surface-raised p-4 [box-shadow:var(--ak-item-detail-input-tooltip-shadow)]"
						content={
							<ItemLineInputTooltip
								input={input}
								title={translateItemFn(item.uid, "title", item.title)}
								disabled={disabled || controller.pending}
								pending={controller.pending}
							/>
						}
					>
						<InputControl
							data-action={
								input.type === "materials"
									? `autofill input ${input.inputIndex + 1}`
									: undefined
							}
							type={input.type === "materials" ? "button" : undefined}
							disabled={input.type === "materials" ? actionDisabled : undefined}
							{...readDataUiFn({
								dataUi: "ItemLineInputControl",
								state: {
									cursor:
										input.type === "units" && !disabled && !lineActionDisabled
											? "default"
											: readControlCursorSemanticFn({
													disabled: actionDisabled,
													intent:
														controller.pending &&
														!ruleDisabled &&
														input.type === "materials"
															? "wait"
															: undefined,
												}),
								},
							})}
							onClick={(event) => {
								if (input.type === "units") {
									event.stopPropagation();
									return;
								}
								if (input.canAutofill)
									controller.activateFn(input.inputIndex, "autofill");
							}}
							onContextMenu={(event) => {
								event.preventDefault();
								event.stopPropagation();
								if (input.canWithdraw)
									controller.activateFn(input.inputIndex, "withdraw");
							}}
							className="relative block cursor-pointer disabled:cursor-default data-[ui-cursor=default]:cursor-default group-data-[ui-layout=strip]/line-inputs:shrink-0"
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
									sourceUrl={game.getResourceUrlFn(baseMaterial.artworkUid)}
									compositeUrl={
										overlayMaterial === undefined
											? undefined
											: game.getResourceUrlFn(overlayMaterial.artworkUid)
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
								disabled={disabled}
								distanceLabel={
									showDistance
										? translate(BoardDistancePresentation[input.distance].label)
										: undefined
								}
							/>
						</InputControl>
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
			alignment={alignment}
		>
			{content}
		</ItemLineInputStrip>
	) : (
		content
	);
};
