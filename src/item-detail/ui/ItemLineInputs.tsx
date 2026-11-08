import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { match } from "ts-pattern";
import { Check, X, CircleCheck, CircleAlert, Scan, Gauge, Tags, Asterisk } from "lucide-react";
import { useItemLineInputs } from "~/item-detail/ui/useItemLineInputs";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ItemDetailArtwork } from "~/item-detail/ui/ItemDetailArtwork";
import { Tooltip } from "~/ui/ui/Tooltip";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import type { projectItemLineInputsFn } from "~/item-detail-read/fn/projectItemLineInputsFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Scrollable } from "~/ui/ui/Scrollable";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";

/** Lists accepted definitions, independently of current Board availability. */
const GroupInputMembers = ({ group }: { readonly group: string }) => {
	const game = useGameEngine();
	const { translate } = useGameTranslation();
	const { translateItemFn } = useGamePackTranslation();
	const items = selectItemsFn({
		items: [
			...game.config.itemById.values(),
		],
		selector: {
			type: "group",
			group,
		},
	});
	return (
		<div
			className="grid gap-2 border-t border-line/60 pt-3"
			data-ui="ItemLineInputGroupMembers"
		>
			<strong className="text-xs font-semibold text-foreground">
				{translate("Any of these Items")}
			</strong>
			<div className="grid max-h-60 gap-2 overflow-y-auto">
				{items.map((item) => (
					<div
						key={item.uid}
						className="flex min-w-0 items-center gap-2"
					>
						<ItemDetailArtwork
							itemUid={item.uid}
							className="size-10 shrink-0"
						/>
						<span className="min-w-0 text-xs leading-5 text-foreground">
							{translateItemFn(item.uid, "title", item.title)}
						</span>
					</div>
				))}
			</div>
		</div>
	);
};

// Material inputs read only eligible Board stock.
const inputReachDescription = {
	any: "Anywhere on the same board as this item.",
	self: "On the same square as this item.",
	close: "On a neighboring square, including diagonals.",
	"near-close": "One or two squares away, including diagonals.",
	near: "Exactly two squares away, including diagonals.",
	far: "Anywhere else on the same board as this item.",
} satisfies Record<projectItemLineInputsFn.MaterialInput["distance"], string>;

/** Each exact recipe owns its initial strip position; live slot changes retain the player's scroll. */
const ItemLineInputStrip = ({
	ownerItemId,
	productionUid,
	ruleDisabled,
	alignment,
	children,
}: {
	readonly ownerItemId?: IdSchema.Type;
	readonly productionUid: IdSchema.Type;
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
		productionUid,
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
		projectItemLineInputsFn.MaterialInput,
		"quantity" | "availableQuantity" | "paid"
	>;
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

/** Requirements and current allocation are facts, not a second input interaction surface. */
const ItemLineInputTooltip = ({
	input,
	title,
	groupMembers,
}: {
	readonly input: projectItemLineInputsFn.MaterialInput;
	readonly title: string;
	readonly groupMembers?: ReactNode;
}) => {
	const { translate } = useGameTranslation();
	const status = match(input)
		.with(
			{
				ready: undefined,
				paid: false,
			},
			() => ({
				kind: "reference",
				icon: Scan,
				label: translate("Reference"),
			}),
		)
		.with(
			{
				paid: true,
			},
			() => ({
				kind: "paid",
				icon: CircleCheck,
				label: translate("Paid when work started."),
			}),
		)
		.with(
			{
				ready: true,
			},
			() => ({
				kind: "ready",
				icon: CircleCheck,
				label: translate("Ready for this recipe."),
			}),
		)
		.otherwise(() => ({
			kind: "missing",
			icon: CircleAlert,
			label: translate("You still need this ingredient."),
		}));
	const StatusIcon = status.icon;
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
			{groupMembers}
			<div
				className="grid auto-cols-fr grid-flow-col gap-3 border-t border-line/60 pt-3 tabular-nums"
				data-ui="ItemLineInputTooltipQuantities"
			>
				<div className="grid content-start gap-0.5">
					<span className="text-[0.6875rem] leading-4 text-muted">
						{translate("Required")}
					</span>
					<strong className="text-base leading-6 font-semibold text-foreground">
						{input.quantity}
					</strong>
				</div>
				{input.availableQuantity === undefined ? null : (
					<div className="grid content-start gap-0.5">
						<span className="text-[0.6875rem] leading-4 text-muted">
							{translate("Available")}
						</span>
						<strong className="text-base leading-6 font-semibold text-foreground">
							{input.availableQuantity}
						</strong>
					</div>
				)}
			</div>
			<div
				className="flex items-start gap-2 border-t border-line/60 pt-3"
				data-ui="ItemLineInputTooltipDistance"
			>
				<Scan className="mt-0.5 size-3.5 shrink-0 text-subtle" />
				<p className="min-w-0 text-[0.6875rem] leading-[1.125rem] text-muted">
					{translate(inputReachDescription[input.distance])}{" "}
				</p>
			</div>
		</div>
	);
};

/** Paid work never rechecks or charges the owner’s current Counter balance. */
const ItemCounterInput = ({ input }: { readonly input: projectItemLineInputsFn.CounterInput }) => {
	const game = useGameEngine();
	const { translate } = useGameTranslation();
	const { translateCounterFn } = useGamePackTranslation();
	const definition =
		input.counterOwnerItemUid === undefined
			? undefined
			: game.config.itemById
					.get(input.counterOwnerItemUid)
					?.counters?.find(({ uid }) => uid === input.counterUid);
	const title =
		definition === undefined || input.counterOwnerItemUid === undefined
			? translate("Counter")
			: translateCounterFn(input.counterOwnerItemUid, input.counterUid, definition.title);
	return (
		<Tooltip
			contentClassName="w-72 rounded-xl border border-overlay/70 bg-surface-raised p-4"
			content={
				<div
					className="grid gap-3"
					data-ui="ItemCounterInputTooltip"
				>
					<strong className="text-sm font-semibold text-foreground">{title}</strong>
					<div className="grid grid-cols-2 gap-3 tabular-nums">
						<div className="grid gap-0.5">
							<span className="text-xs text-muted">{translate("Required")}</span>
							<strong className="text-base text-foreground">{input.cost}</strong>
						</div>
						{input.available === undefined ? null : (
							<div className="grid gap-0.5">
								<span className="text-xs text-muted">{translate("Available")}</span>
								<strong className="text-base text-foreground">
									{input.available}
								</strong>
							</div>
						)}
					</div>
					<p className="text-xs leading-relaxed text-subtle">
						{input.paid
							? translate("Paid when work started.")
							: translate("One item pays the whole cost when work starts.")}{" "}
						{translate("Canceling work does not return this payment.")}
					</p>
				</div>
			}
		>
			<span
				className="group/counter-input flex size-[var(--ak-item-detail-line-input-size)] shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-line bg-secondary px-2 text-center group-data-[ui-compact=true]/line-inputs:size-23 group-data-[ui-compact=true]/line-inputs:group-data-[ui-layout=strip]/line-inputs:size-22"
				{...readDataUiFn({
					dataUi: "ItemCounterInput",
					state: {
						ready: input.ready,
						paid: input.paid,
					},
				})}
			>
				<Gauge className="size-5 shrink-0 text-muted group-data-[ui-ready=true]/counter-input:text-accent" />
				<span className="w-full truncate text-xs leading-4 font-semibold text-foreground">
					{title}
				</span>
				<strong className="text-lg leading-6 font-bold tabular-nums text-subtle group-data-[ui-ready=true]/counter-input:text-accent">
					−{input.cost}
				</strong>
				{input.paid ? (
					<span className="inline-flex items-center gap-1 text-[0.6875rem] leading-4 text-success">
						<Check className="size-3" />
						{translate("Paid")}
					</span>
				) : null}
			</span>
		</Tooltip>
	);
};

interface ItemLineInputsProps extends useItemLineInputs.Props {
	readonly compact?: boolean;
	readonly layout?: "wrap" | "strip";
	readonly alignment?: "start" | "center";
	readonly disabled: boolean;
	readonly ruleDisabled: boolean;
}

/** Both Material and Counter requirements expose canonical readiness and paid work. */
export const ItemLineInputs = ({
	ownerItemId,
	ownerItemUid,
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
		ownerItemUid,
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
			{inputs.map((input) =>
				match(input)
					.with(
						{
							type: "counter",
						},
						(input) => (
							<ItemCounterInput
								key={input.inputIndex}
								input={input}
							/>
						),
					)
					.with(
						{
							type: "materials",
						},
						(input) => {
							const selection = match(input.selector)
								.with(
									{
										type: "any",
									},
									() => ({
										title: translate("Any Item"),
										groupMembers: undefined,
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
											groupMembers: undefined,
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
									({ group }) => ({
										title: `${translate("Group")}: ${group}`,
										groupMembers: <GroupInputMembers group={group} />,
										artwork: (
											<span className="grid size-[var(--ak-item-detail-line-input-size)] place-content-center gap-1 rounded-xl bg-canvas/70 p-2 text-accent group-data-[ui-compact=true]/line-inputs:size-23 group-data-[ui-compact=true]/line-inputs:group-data-[ui-layout=strip]/line-inputs:size-22">
												<Tags className="mx-auto size-9" />
												<span className="line-clamp-2 text-xs font-semibold text-foreground">
													{group}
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
											groupMembers={selection.groupMembers}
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
													? translate(
															BoardDistancePresentation[
																input.distance
															].label,
														)
													: undefined
											}
										/>
									</span>
								</Tooltip>
							);
						},
					)
					.exhaustive(),
			)}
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
