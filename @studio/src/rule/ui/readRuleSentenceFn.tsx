// long-file: 346 lines; one Rule sentence: per-primitive wording and its emphasis rendering share the SentenceFragment contract.
import { GameClock } from "~/game-time/constant/GameClock";
import type { ReactNode } from "react";
import { match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { ConditionDistancePresentation } from "~studio/item-query/ui/ConditionDistancePresentation";
import { formatConditionRangeFn } from "~studio/production-condition/fn/formatConditionRangeFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { readSelectorLabelFn } from "~studio/item-definition/fn/readSelectorLabelFn";
import { PatternCellPositions } from "~studio/rule/constant/PatternCellPositions";

interface SentenceFragment {
	readonly text: string;
	readonly emphasis?: "value" | "measure" | "operator";
}

const numberTextFn = (value: number): string => (Number.isFinite(value) ? String(value) : "—");

const timeTextFn = (value: number): string => {
	if (!GameTimeSchema.safeParse(value).success) return "—";
	const remainderMs = value % GameClock.MinuteMs;
	return remainderMs === 0
		? formatGameTimeFn(value)
		: `${formatGameTimeFn(value)} + ${remainderMs} ms`;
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

const ruleBodyFn = (rule: RuleSchema.Type, config: GameConfig): readonly SentenceFragment[] => {
	const valueFn = (text: string): SentenceFragment => ({
		text,
		emphasis: "value",
	});
	const measureFn = (text: string): SentenceFragment => ({
		text,
		emphasis: "measure",
	});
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
						(spaceUid === 0 ? "—" : `missing Space: ${spaceUid}`),
				),
			],
		)
		.with(
			{
				type: "has-counter",
			},
			({ counterUid }) => [
				{
					text: "this Item has Counter ",
				},
				valueFn(
					config.counters.find(({ uid }) => uid === counterUid)?.title ??
						(counterUid === 0 ? "Choose a Counter" : String(counterUid)),
				),
			],
		)

		.with(
			{
				type: "counter",
			},
			(current) => {
				const counter = config.counters.find(({ uid }) => uid === current.counterUid);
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
									counterUid: 0,
								},
								() => "Choose a Counter",
							)
							.otherwise(() => `Counter ${current.counterUid}`),
					),
					{
						text: " on this Item is ",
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
										.with(
											{
												type: "any",
											},
											() => "anything",
										)
										.otherwise((selector) =>
											readSelectorLabelFn({
												groups: config.groups,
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
						groups: config.groups,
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
				type: "atmosphere-phase",
			},
			({ space, atmosphereUid, phaseUid }) => {
				const atmosphere = config.atmospheres.find(({ uid }) => uid === atmosphereUid);
				const phase = atmosphere?.lighting.phases.find(({ uid }) => uid === phaseUid);
				return [
					...(phaseUid === undefined
						? [
								{
									text: "Atmosphere only: ",
								},
							]
						: [
								{
									text: "phase ",
								},
								valueFn(phase?.title ?? `missing phase: ${phaseUid}`),
								{
									text: " of ",
								},
							]),
					valueFn(
						atmosphere?.title ??
							(atmosphereUid === 0 ? "—" : `missing Atmosphere: ${atmosphereUid}`),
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
										(spaceUid === 0 ? "—" : `missing Space: ${spaceUid}`),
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
								text: "the time range is empty",
							},
						]
					: [
							{
								text: "game time is from ",
							},
							measureFn(timeTextFn(min)),
							{
								text: " until ",
							},
							measureFn(timeTextFn(max)),
							{
								text: min > max ? " (across midnight)" : "",
							},
						],
		)
		.exhaustive();
};

export const readRuleSentenceFn = (rule: RuleSchema.Type, config: GameConfig): ReactNode => {
	const body = ruleBodyFn(rule, config);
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
	return fragments.map(({ text, emphasis }, index) =>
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
	);
};
