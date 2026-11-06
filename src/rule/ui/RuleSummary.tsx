import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Fragment, type ReactNode } from "react";
import { match, P } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { formatGameTimeFn } from "~/game-time/fn/formatGameTimeFn";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { ConditionDistancePresentation } from "~/item-query/ui/ConditionDistancePresentation";
import { formatConditionRangeFn } from "~/production-condition/fn/formatConditionRangeFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import { LightColorToleranceScale } from "~/rule/constant/LightColorToleranceScale";
import { PatternCellPositions } from "~/rule/constant/PatternCellPositions";

interface Props {
	readonly condition: ConditionSchema.Type;
	readonly wrap?: boolean;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "counters">;
}

interface SentenceFragment {
	readonly text: string;
	readonly emphasis?: "value" | "measure" | "operator";
}

const numberTextFn = (value: number): string => (Number.isFinite(value) ? String(value) : "—");

const timeTextFn = (value: number): string => {
	if (!GameTimeSchema.safeParse(value).success) return "—";
	const fraction = Math.round((value - Math.floor(value)) * 10_000) / 10_000;
	return fraction === 0
		? formatGameTimeFn(value)
		: `${formatGameTimeFn(value)} + ${fraction} min`;
};

const rangeTextFn = (min?: number, max?: number): string => {
	if (
		// biome-ignore lint/plugin/review-long-condition: An absent interval and either nonfinite endpoint all render the same unavailable range placeholder.
		(min === undefined && max === undefined) ||
		(min !== undefined && !Number.isFinite(min)) ||
		(max !== undefined && !Number.isFinite(max))
	)
		return "—";
	return formatConditionRangeFn({
		min,
		max,
	});
};

const negateFn = (content: ReactNode, not: boolean): ReactNode =>
	not ? (
		<>
			<strong className="font-semibold text-accent">NOT</strong> ({content})
		</>
	) : (
		content
	);

const ruleBodyFn = (
	rule: RuleSchema.Type,
	config: GameConfig,
	ownerItem?: Pick<ItemSchema.Type, "uid" | "counters">,
): readonly SentenceFragment[] => {
	const valueFn = (text: string): SentenceFragment => ({
		text,
		emphasis: "value",
	});
	const measureFn = (text: string): SentenceFragment => ({
		text,
		emphasis: "measure",
	});
	const itemFn = (uid: string) =>
		valueFn(config.itemById.get(uid)?.title ?? (uid === "" ? "—" : `missing Item: ${uid}`));
	return match(rule)
		.with(
			{
				type: "in-space",
			},
			({ spaceUid }) => [
				{
					text: "the physical room uses Space ",
				},
				valueFn(
					config.spaces.find(({ uid }) => uid === spaceUid)?.title ??
						(spaceUid === "" ? "—" : `missing Space: ${spaceUid}`),
				),
			],
		)
		.with(
			{
				type: "counter",
			},
			(current) => {
				const selectedItemUid = match(current.target)
					.with(
						{
							type: "self",
						},
						() => ownerItem?.uid,
					)
					.with(
						{
							type: "query",
						},
						({ itemUid }) => itemUid,
					)
					.exhaustive();
				const selectedItem = match(selectedItemUid)
					.with(undefined, () => undefined)
					.otherwise((uid) =>
						uid === ownerItem?.uid ? ownerItem : config.itemById.get(uid),
					);
				const counter = selectedItem?.counters?.find(
					({ uid }) => uid === current.counterUid,
				);
				const comparison: SentenceFragment[] = [];
				if (current.min !== undefined)
					comparison.push(
						measureFn(
							`${current.minInclusive ? "≥" : ">"} ${numberTextFn(current.min)}`,
						),
					);
				if (current.max !== undefined) {
					if (comparison.length > 0)
						comparison.push({
							text: " and ",
						});
					comparison.push(
						measureFn(
							`${current.maxInclusive ? "≤" : "<"} ${numberTextFn(current.max)}`,
						),
					);
				}
				return [
					valueFn(
						match({
							counter,
							selectedItem,
							counterUid: current.counterUid,
						})
							.with(
								{
									counter: P.not(undefined),
								},
								({ counter }) => counter.title || "Unnamed Counter",
							)
							.with(
								{
									counterUid: "",
								},
								() => "Choose a Counter",
							)
							.with(
								{
									selectedItem: undefined,
								},
								() => "Unresolved Counter",
							)
							.otherwise(() => "Missing Counter"),
					),
					{
						text: " on ",
					},
					...match(current.target)
						.with(
							{
								type: "self",
							},
							() => [
								{
									text: "this Item",
								},
							],
						)
						.with(
							{
								type: "query",
							},
							({ itemUid, distance }) => [
								{
									text: "at least one ",
								},
								itemFn(itemUid),
								{
									text: " ",
								},
								valueFn(ConditionDistancePresentation[distance].phrase),
							],
						)
						.exhaustive(),
					{
						text: " is ",
					},
					...(comparison.length === 0
						? [
								{
									text: "—",
								},
							]
						: comparison),
				];
			},
		)
		.with(
			{
				type: "pattern",
			},
			({ cells }) => [
				{
					text: "the Board pattern is ",
				},
				...(cells.length === 0
					? [
							{
								text: "—",
							},
						]
					: cells
							.toSorted((left, right) => left.dy - right.dy || left.dx - right.dx)
							.flatMap<SentenceFragment>(({ dx, dy, expect }, index) => [
								...(index === 0
									? []
									: [
											{
												text: " and ",
												emphasis: "operator" as const,
											},
										]),
								{
									text: `${PatternCellPositions.find((position) => position.dx === dx && position.dy === dy)?.label.toLowerCase() ?? `(${dx}, ${dy})`}: `,
								},
								valueFn(
									match(expect)
										.with("empty", () => "nothing")
										.with("occupied", () => "anything")
										.otherwise((selector) =>
											readSelectorLabelFn({
												selector,
												items: config.itemById,
												emptyLabel: "—",
											}),
										),
								),
							])),
			],
		)
		.with(
			{
				type: "range",
			},
			({ query, min, max }) => [
				{
					text: "the count of ",
				},
				valueFn(
					readSelectorLabelFn({
						selector: query.selector,
						items: config.itemById,
					}),
				),
				{
					text: " ",
				},
				valueFn(ConditionDistancePresentation[query.distance].phrase),
				{
					text: " is ",
				},
				measureFn(rangeTextFn(min, max)),
			],
		)
		.with(
			{
				type: "illumination",
			},
			({ min, max }) => [
				{
					text: "light at the starting cell is ",
				},
				measureFn(rangeTextFn(min, max)),
			],
		)
		.with(
			{
				type: "light-color",
			},
			({ color, tolerance }) => [
				{
					text: "light at the starting cell matches ",
				},
				valueFn(color.toUpperCase()),
				{
					text: " within tolerance ",
				},
				measureFn(numberTextFn(tolerance * LightColorToleranceScale)),
				{
					text: " color points",
				},
			],
		)
		.with(
			{
				type: "atmosphere-point",
			},
			({ space, atmosphereUid, pointUid }) => {
				const atmosphere = config.atmospheres.find(({ uid }) => uid === atmosphereUid);
				const point = atmosphere?.lighting.frames.find(({ uid }) => uid === pointUid);
				return [
					{
						text: "point ",
					},
					valueFn(point?.title ?? (pointUid === "" ? "—" : `missing point: ${pointUid}`)),
					{
						text: " of ",
					},
					valueFn(
						atmosphere?.title ??
							(atmosphereUid === "" ? "—" : `missing Atmosphere: ${atmosphereUid}`),
					),
					{
						text: " is active in ",
					},
					...match(space)
						.with(
							{
								type: "origin",
							},
							() => [
								{
									text: "the physical room",
								},
							],
						)
						.with(
							{
								type: "space",
							},
							({ spaceUid }) => [
								{
									text: "the global Space ",
								},
								valueFn(
									config.spaces.find(({ uid }) => uid === spaceUid)?.title ??
										(spaceUid === "" ? "—" : `missing Space: ${spaceUid}`),
								),
							],
						)
						.exhaustive(),
				];
			},
		)
		.with(
			{
				type: "time",
			},
			({ min, max }) =>
				min === max && GameTimeSchema.safeParse(min).success
					? [
							{
								text: "game time is exactly ",
							},
							measureFn(timeTextFn(min)),
						]
					: [
							{
								text: "game time is between ",
							},
							measureFn(timeTextFn(min)),
							{
								text: " and ",
							},
							measureFn(timeTextFn(max)),
							{
								text: min > max ? " (across midnight)" : "",
							},
						],
		)
		.exhaustive();
};

/** Plain picker labels and rich summaries project the same primitive sentence. */
export const readRuleSentenceFn = (
	rule: RuleSchema.Type,
	config: GameConfig,
	ownerItem?: Pick<ItemSchema.Type, "uid" | "counters">,
): {
	readonly text: string;
	readonly content: ReactNode;
} => {
	const body = ruleBodyFn(rule, config, ownerItem);
	const fragments: readonly SentenceFragment[] = rule.not
		? [
				{
					text: "NOT",
					emphasis: "operator",
				},
				{
					text: " (",
				},
				...body,
				{
					text: ")",
				},
			]
		: body;
	return {
		text: fragments.map(({ text }) => text).join(""),
		content: fragments.map(({ text, emphasis }, index) =>
			match(emphasis)
				.with("value", () => (
					<strong
						key={index}
						className="text-sm font-semibold tabular-nums text-foreground"
					>
						{text}
					</strong>
				))
				.with("measure", () => (
					<strong
						key={index}
						className="text-base font-semibold tabular-nums text-accent"
					>
						{text}
					</strong>
				))
				.with("operator", () => (
					<strong
						key={index}
						className="text-sm font-semibold text-accent"
					>
						{text}
					</strong>
				))
				.with(undefined, () => text)
				.exhaustive(),
		),
	};
};

const conditionBodyFn = (
	node: ConditionSchema.Node,
	config: GameConfig,
	ownerItem: Props["ownerItem"],
	nested = false,
): ReactNode => {
	if (node.type !== "group") return readRuleSentenceFn(node, config, ownerItem).content;
	if (node.children.length === 0) return undefined;
	const body = node.children.map((child, index) => (
		<Fragment key={child.type === "group" ? child.uid : index}>
			{index === 0 ? null : (
				<span className="font-medium text-foreground"> {node.operator} </span>
			)}
			{conditionBodyFn(child, config, ownerItem, true)}
		</Fragment>
	));
	return negateFn(nested && !node.not ? <>({body})</> : body, node.not === true);
};

/** Prose describes the editable draft; Save owns validation feedback. */
export const RuleSummary = ({ condition, ownerItem, wrap }: Props) => {
	const { config } = useStudioProject();
	const body = conditionBodyFn(condition.root, config, ownerItem);
	const sentence =
		body === undefined ? (
			"—"
		) : (
			<>
				<span className="font-medium text-foreground">Passes when </span>
				{body}.
			</>
		);
	return (
		<p
			className="min-w-0 text-sm leading-6 text-muted data-[ui-wrap=false]:truncate"
			{...readDataUiFn({
				dataUi: "RuleSummary",
				state: {
					wrap: wrap ?? false,
				},
			})}
		>
			{sentence}
		</p>
	);
};
