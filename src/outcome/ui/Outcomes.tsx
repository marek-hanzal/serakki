import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { Info } from "lucide-react";
import { twMerge } from "tailwind-merge";
import { isMatching, match, P } from "ts-pattern";
import type { ReactNode } from "react";

import type { OutcomeProjection } from "~/outcome/type/OutcomeProjection";
import { QuantityValue } from "~/item-definition/ui/QuantityValue";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";

type OutcomesVariant = "compact" | "studio-tree";

type NonItemOutcome =
	| OutcomeProjection.Order
	| OutcomeProjection.Move
	| OutcomeProjection.Lock
	| OutcomeProjection.Space
	| OutcomeProjection.SpaceReset
	| OutcomeProjection.Atmosphere
	| OutcomeProjection.Playlist
	| OutcomeProjection.Time
	| OutcomeProjection.Replace
	| OutcomeProjection.SelfDrop
	| OutcomeProjection.Counter
	| OutcomeProjection.Remove;

// Keep the caller's concrete Item subtype for its render callbacks; a generic match loses it.
const isItemOutcomeFn = <Item extends OutcomeProjection.Item>(
	outcome: Item | NonItemOutcome,
): outcome is Item =>
	isMatching({
		type: "item",
	})(outcome);

const OutcomeItem = <Item extends OutcomeProjection.Item>({
	item,
	eyebrow,
	renderItemDetailFn,
	renderItemFn,
	variant,
}: {
	readonly item: Item;
	readonly renderItemDetailFn?: (item: Item) => ReactNode;
	readonly renderItemFn: (item: Item, eyebrow?: ReactNode) => ReactNode;
	readonly variant: OutcomesVariant;
	readonly eyebrow?: ReactNode;
}) => {
	const { translate } = useGameTranslation();
	const destinationLabel =
		item.destinationLabel ??
		(item.spaceUid === undefined ? undefined : (item.spaceTitle ?? item.spaceUid));
	return (
		<div
			className="grid gap-1.5"
			data-ui="TileLineOutcomeItem"
		>
			<div
				className={twMerge(
					"flex min-w-0 items-center justify-between gap-4 text-sm",
					variant === "studio-tree" && "border-l-2 border-accent",
				)}
			>
				{renderItemFn(item, eyebrow)}
				<span className="shrink-0 text-lg font-bold tabular-nums text-foreground">
					×<QuantityValue quantity={item.quantity} />
				</span>
			</div>
			{destinationLabel === undefined ? null : (
				<p className="text-xs text-muted">
					{translate("Target space:")} {destinationLabel}
				</p>
			)}
			{item.position === undefined ? null : (
				<p className="text-xs text-muted">
					{translate("Drop origin: (")}
					{item.position.x}, {item.position.y})
				</p>
			)}
			{item.targetLabel === undefined ? null : (
				<p className="text-xs text-muted">Target: {item.targetLabel}</p>
			)}
			{item.activeRuleHints.map((hint, index) => (
				<p
					className="flex items-start gap-1.5 text-xs text-muted"
					data-ui="TileLineOutcomeRuleHint"
					key={`${hint}-${index}`}
				>
					<Info className="mt-px size-3.5 shrink-0 text-secondary-foreground" />
					<span>{hint}</span>
				</p>
			))}
			{renderItemDetailFn?.(item)}
		</div>
	);
};

const OutcomeGroup = <Item extends OutcomeProjection.Item>({
	outcome,
	chance,
	renderItemDetailFn,
	renderNonItemDetailFn,
	renderItemFn,
	renderSpaceReferenceFn,
	variant,
}: {
	readonly outcome: OutcomeProjection.Roll<Item>["outcome"];
	readonly chance?: number;
	readonly renderItemDetailFn?: (item: Item) => ReactNode;
	readonly renderNonItemDetailFn?: (outcome: NonItemOutcome) => ReactNode;
	readonly renderItemFn: (item: Item, eyebrow?: ReactNode) => ReactNode;
	readonly renderSpaceReferenceFn?: (spaceUid: string, label: ReactNode) => ReactNode;
	readonly variant: OutcomesVariant;
}) => {
	const { translate } = useGameTranslation();
	const { translateCounterFn, translateItemFn, translateLineFn } = useGamePackTranslation();

	const renderSpaceFn = (spaceUid: string, label: ReactNode) =>
		renderSpaceReferenceFn?.(spaceUid, label) ?? label;
	const renderNonItemFn = (item: NonItemOutcome): ReactNode =>
		match(item)
			.with(
				{
					type: "order",
				},
				(order) => (
					<span className="grid gap-1">
						<span>{translate("Order")}</span>
						<span className="text-xs text-muted">
							{match(order.target)
								.with(
									{
										type: "self",
									},
									() => translate("Self"),
								)
								.with(
									{
										type: "query",
									},
									({ query }) => (
										<>
											{translateItemFn(
												query.selector.itemUid,
												"title",
												order.targetItemTitle ?? query.selector.itemUid,
											)}
											{" · "}
											{translate(
												BoardDistancePresentation[query.distance].label,
											)}
										</>
									),
								)
								.exhaustive()}
							{" · "}
							{match(order)
								.with(
									{
										lineUid: P.string,
										title: P.string,
									},
									({ lineUid, title }) =>
										translateLineFn(lineUid, "title", title),
								)
								.otherwise(({ title, productionUid }) => title ?? productionUid)}
						</span>
						{variant === "studio-tree" ? (
							<span className="text-xs text-muted">
								Production UID: {order.productionUid}
							</span>
						) : null}
					</span>
				),
			)
			.with(
				{
					type: "time",
				},
				({ time }) => (
					<>
						{translate("Time")} · {formatGameTimeFn(time)}
					</>
				),
			)
			.with(
				{
					type: "self-drop",
				},
				(value) => (
					<span>
						Drop Self · {value.placement === "random" ? "Random" : "Local"}
						{value.destinationLabel === undefined ? "" : ` · ${value.destinationLabel}`}
					</span>
				),
			)
			.with(
				{
					type: "replace",
				},
				(value) => <span>Replace Self → {value.title}</span>,
			)
			.with(
				{
					type: "counter",
				},
				(counter) => {
					const title = match(counter)
						.with(
							{
								title: P.string,
								counterOwnerItemUid: P.string,
							},
							({ title, counterOwnerItemUid }) =>
								translateCounterFn(counterOwnerItemUid, counter.counterUid, title),
						)
						.with(
							{
								title: P.string,
							},
							({ title }) => title,
						)
						.otherwise(() => counter.counterUid || translate("Counter not found."));
					return (
						<>
							{title}
							<strong className="ml-2 font-semibold tabular-nums text-accent">
								{counter.operation === "add" ? "+" : "−"}
								{counter.amount}
							</strong>
							{counter.targetItemTitle === undefined ||
							counter.counterOwnerItemUid === undefined ? null : (
								<span className="ml-2 text-muted">
									·{" "}
									{translateItemFn(
										counter.counterOwnerItemUid,
										"title",
										counter.targetItemTitle,
									)}
								</span>
							)}
						</>
					);
				},
			)
			.with(
				{
					type: "remove",
				},
				() => <>{translate("Remove")}</>,
			)
			.with(
				{
					type: "atmosphere",
				},
				({ atmosphereUid, title }) => <span>Atmosphere · {title ?? atmosphereUid}</span>,
			)
			.with(
				{
					type: "playlist",
				},
				({ playlistUid, title }) => (
					<>
						{translate("Playlist ·")}{" "}
						{playlistUid === undefined
							? translate("Global playlist")
							: (title ?? translate("Playlist not found."))}
					</>
				),
			)
			.with(
				{
					type: "lock",
				},
				() => <>{translate("Lock")}</>,
			)
			.with(
				{
					type: "move",
				},
				({ title }) => (
					<>
						{translate("Move")} · {title ?? translate("Wander")}
					</>
				),
			)
			.with(
				{
					type: "space",
				},
				({ space, spaceTitle }) =>
					match(space)
						.with(
							{
								type: "inventory",
							},
							({ spaceUid }) =>
								renderSpaceFn(
									spaceUid,
									<>
										{translate("Inventory ·")} {spaceTitle ?? spaceUid}
									</>,
								),
						)
						.with("previous", () => translate("Previous Space"))
						.with(
							{
								type: "space",
							},
							({ spaceUid }) =>
								renderSpaceFn(
									spaceUid,
									<>
										{translate("Space")} {spaceTitle ?? spaceUid}
									</>,
								),
						)
						.exhaustive(),
			)
			.with(
				{
					type: "space-reset",
				},
				({ spaceUid, title, targetSpaceUid }) => (
					<>
						{renderSpaceFn(
							spaceUid,
							<>
								{translate("Reset Space")} {title ?? spaceUid}
							</>,
						)}
						{targetSpaceUid === undefined ? null : (
							<>
								{" · "}
								{translate("Space")} {targetSpaceUid}
							</>
						)}
					</>
				),
			)
			.exhaustive();
	const eyebrow =
		chance === undefined ? undefined : (
			<span className="mb-1 block text-xs font-medium uppercase tracking-[0.08em] text-muted">
				{Math.round(chance * 100)}
				{translate("% chance")}
			</span>
		);
	return (
		<div
			className={variant === "studio-tree" ? "flex flex-col gap-3" : "flex flex-col gap-1.5"}
			data-ui={chance === undefined ? "TileLineOutcomeSequence" : "TileLineOutcomeRoll"}
		>
			{outcome.map((item, index) =>
				isItemOutcomeFn(item) ? (
					<OutcomeItem
						key={index}
						item={item}
						eyebrow={eyebrow}
						renderItemDetailFn={renderItemDetailFn}
						renderItemFn={renderItemFn}
						variant={variant}
					/>
				) : (
					<div
						key={index}
						data-ui="NonItemOutcome"
						className="grid gap-1.5 text-sm"
					>
						<div>
							{eyebrow}
							{renderNonItemFn(item)}
						</div>
						{item.activeRuleHints.map((hint, hintIndex) => (
							<p
								key={hintIndex}
								className="text-xs text-muted"
							>
								{hint}
							</p>
						))}
						{renderNonItemDetailFn?.(item)}
					</div>
				),
			)}
		</div>
	);
};

/** Renders every authored outcome alternative and roll for one visible product line. */
export const Outcomes = <Item extends OutcomeProjection.Item>({
	emptyLabel,
	outcome,
	renderItemDetailFn,
	renderNonItemDetailFn,
	renderItemFn,
	renderSetDetailFn,
	renderSpaceReferenceFn,
	variant = "compact",
}: {
	readonly emptyLabel?: ReactNode;
	readonly outcome: readonly OutcomeProjection.Set<Item>[];
	readonly renderItemDetailFn?: (item: Item) => ReactNode;
	readonly renderNonItemDetailFn?: (outcome: NonItemOutcome) => ReactNode;
	readonly renderItemFn: (item: Item, eyebrow?: ReactNode) => ReactNode;
	readonly renderSetDetailFn?: (set: OutcomeProjection.Set<Item>) => ReactNode;
	readonly renderSpaceReferenceFn?: (spaceUid: string, label: ReactNode) => ReactNode;
	readonly variant?: OutcomesVariant;
}) => {
	const { translate } = useGameTranslation();

	const totalWeight = outcome.reduce((total, set) => total + (set.weight ?? 0), 0);
	return (
		<section
			className="min-w-0"
			data-ui="Outcomes"
			data-variant={variant}
		>
			{outcome.length === 0 ? (
				<p className="py-3 text-sm text-muted">{emptyLabel ?? translate("No outcome")}</p>
			) : (
				<div className="flex flex-col gap-6">
					{outcome.map((set, setIndex) => (
						<div
							key={`${setIndex}:${set.weight}`}
							className="min-w-0"
						>
							{outcome.length > 1 ? (
								<header
									className="mb-3 flex items-center gap-3"
									data-ui="OutcomeSetHeading"
								>
									<h5 className="shrink-0 text-lg font-semibold text-foreground">
										{translate("Outcome set")} {setIndex + 1}
									</h5>
									<span className="min-w-0 flex-1 border-t border-line-strong" />
									<span className="shrink-0 text-lg font-bold tabular-nums text-foreground">
										{translate("Weight")} {set.weight} ·{" "}
										{Number(
											(((set.weight ?? 0) / totalWeight) * 100).toFixed(1),
										)}{" "}
										%
									</span>
								</header>
							) : null}
							{renderSetDetailFn?.(set)}
							{set.activeRuleHints.map((hint, index) => (
								<p
									className="mb-1.5 flex items-start gap-1.5 text-xs text-muted"
									data-ui="TileLineOutcomeSetRuleHint"
									key={`${hint}-${index}`}
								>
									<Info className="mt-px size-3.5 shrink-0 text-secondary-foreground" />
									<span>{hint}</span>
								</p>
							))}
							<div
								className={
									variant === "studio-tree"
										? "flex flex-col gap-3"
										: "flex flex-col gap-1.5"
								}
							>
								{match(set)
									.with(
										{
											type: "sequence",
										},
										({ outcome }) => (
											<OutcomeGroup
												outcome={outcome}
												renderItemDetailFn={renderItemDetailFn}
												renderNonItemDetailFn={renderNonItemDetailFn}
												renderItemFn={renderItemFn}
												renderSpaceReferenceFn={renderSpaceReferenceFn}
												variant={variant}
											/>
										),
									)
									.with(
										{
											type: "roll",
										},
										({ roll }) =>
											roll.map((entry, rollIndex) => (
												<OutcomeGroup
													key={rollIndex}
													outcome={entry.outcome}
													chance={entry.chance}
													renderItemDetailFn={renderItemDetailFn}
													renderNonItemDetailFn={renderNonItemDetailFn}
													renderItemFn={renderItemFn}
													renderSpaceReferenceFn={renderSpaceReferenceFn}
													variant={variant}
												/>
											)),
									)
									.exhaustive()}
							</div>
						</div>
					))}
				</div>
			)}
		</section>
	);
};
