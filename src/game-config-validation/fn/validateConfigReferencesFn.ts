import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readItemRuleSetSubjectsFn } from "~/item-definition/fn/readItemRuleSetSubjectsFn";
import { readAuthoredSpaceReferencesFn } from "~/game-config-validation/fn/readAuthoredSpaceReferencesFn";
import { isMatching, match, P } from "ts-pattern";

import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProductionConditionFields } from "~/production/constant/ProductionConditionFields";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import type { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import type { CounterTargetSchema } from "~/counter/schema/CounterTargetSchema";

import { readItemLineEntriesFn } from "./readItemLineEntriesFn";
import { readItemOutcomeEntriesFn } from "./readItemOutcomeEntriesFn";

const validateSelectorReferenceFn = ({
	config,
	selector,
	path,
	source,
}: {
	config: GameConfig;
	selector: SelectorSchema.Type;
	path: DiagnosticPathSchema.Type;
	source?: string;
}): GameDiagnosticsSchema.Type => {
	const reference = match(selector)
		.with(
			{
				type: "any",
			},
			() => undefined,
		)
		.with(
			{
				type: "item",
			},
			({ itemUid }) => ({
				exists: config.itemById.has(itemUid),
				field: "itemUid",
				type: DiagnosticRecordEntityEnumSchema.enum.Item,
				id: itemUid,
			}),
		)
		.with(
			{
				type: "group",
			},
			({ group }) => ({
				exists: [
					...config.itemById.values(),
				].some((item) => item.groups?.includes(group)),
				field: "group",
				type: DiagnosticRecordEntityEnumSchema.enum.Group,
				id: group,
			}),
		)
		.exhaustive();
	if (reference === undefined || reference.exists) return [];
	return [
		{
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				...path,
				reference.field,
			],
			source,
			message: `Selector references missing ${reference.type} ${reference.id}.`,
			reference: reference.type,
			referenceId: reference.id,
		} satisfies GameDiagnosticSchema.Type,
	];
};

const validateLineReferencesFn = ({
	config,
	item,
	line,
	path,
	source,
}: {
	config: GameConfig;
	item: ItemSchema.Type;
	line: LineSchema.Type;
	path: DiagnosticPathSchema.Type;
	source?: string;
}) => {
	const inputDiagnostics = line.input.flatMap((input, inputIndex) =>
		match(input)
			.with(
				{
					type: "materials",
				},
				({ query }) =>
					validateSelectorReferenceFn({
						config,
						selector: query.selector,
						path: [
							...path,
							"input",
							inputIndex,
							"query",
							"selector",
						],
						source,
					}),
			)
			.with(
				{
					type: "counter",
				},
				({ target, counterUid }) =>
					validateCounterReferenceFn({
						config,
						item,
						target,
						selfItems: readItemLineSubjectsFn({
							item,
							lineUid: line.uid,
							items: [
								...config.itemById.values(),
							],
						}),
						counterUid,
						path: [
							...path,
							"input",
							inputIndex,
						],
						source,
					}),
			)
			.exhaustive(),
	);
	const uses = readItemLineUsesFn({
		item,
	}).filter((use) => use.lineUid === line.uid);
	const requiresOrdinaryContext =
		uses.length === 0 || uses.some(({ type }) => type !== "interaction");
	const targetSelfUse = uses.some(
		(use) => use.type === "interaction" && use.interactionBranch === "target",
	);
	if (requiresOrdinaryContext || targetSelfUse) {
		for (const [setIndex, set] of readOutcomeSetsFn(line.outcome).entries())
			for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries())
				for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
					if (
						!isMatching(
							{
								type: "item",
								destination: {
									type: "inventory",
									owner: "interaction-target",
								},
							},
							outcome,
						)
					)
						continue;
					if (!requiresOrdinaryContext && outcome.subject !== "self") continue;
					inputDiagnostics.push({
						code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
						issueCode: "invalid-line-context",
						severity: DiagnosticSeverityEnumSchema.enum.Error,
						source,
						path: [
							...path,
							"outcome",
							...readOutcomeSetSourceFn(line.outcome, setIndex),
							...readOutcomeRollSourceFn(set, rollIndex),
							"outcome",
							outcomeIndex,
							"destination",
							"owner",
						],
						message: requiresOrdinaryContext
							? "Inventory owner interaction-target requires an exclusively Apply/Receive-bound Line; an ordinary consumer supplies no interaction target."
							: "Drop Self into its own Inventory is invalid: Target-branch Self is already the interaction-target owner.",
					});
				}
	}
	return [
		...inputDiagnostics,
		...LineConditionFields.flatMap((field) =>
			item.conditions.some(({ uid }) => uid === line[field])
				? []
				: [
						{
							code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							path: [
								...path,
								field,
							],
							source,
							message: `Line ${line.title} ${field} references missing Condition ${line[field]}.`,
							reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
							referenceId: line[field],
						} satisfies GameDiagnosticSchema.Type,
					],
		),
	];
};

const validateConditionReferencesFn = ({
	label = "Outcome",
	item,
	gates,
	unlock,
	path,
	source,
}: {
	item: Pick<ItemSchema.Type, "conditions">;
	gates: OutcomeConditionsSchema.Type | undefined;
	unlock?: string;
	label?: string;
	path: DiagnosticPathSchema.Type;
	source?: string;
}): GameDiagnosticsSchema.Type =>
	[
		...(gates === undefined
			? []
			: OutcomeConditionFields.map((field) => ({
					field,
					uid: gates[field],
				}))),
		...(unlock === undefined
			? []
			: [
					{
						field: "unlock",
						uid: unlock,
					},
				]),
	].flatMap(({ field, uid: conditionUid }) =>
		item.conditions.some(({ uid }) => uid === conditionUid)
			? []
			: [
					{
						code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
						severity: DiagnosticSeverityEnumSchema.enum.Error,
						path: [
							...path,
							field,
						],
						source,
						message: `${label} ${field} references missing Condition ${conditionUid}.`,
						reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
						referenceId: conditionUid,
					} satisfies GameDiagnosticSchema.Type,
				],
	);

/** Counter references keep the selected definition namespace explicit, including queries. */
const validateCounterReferenceFn = ({
	config,
	selfItems = [],
	target,
	counterUid,
	path,
	source,
}: {
	readonly config: GameConfig;
	readonly item?: Pick<ItemSchema.Type, "conditions">;
	readonly selfItems?: readonly ItemSchema.Type[];
	readonly target: CounterTargetSchema.Type;
	readonly counterUid: string;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
}): GameDiagnosticsSchema.Type => {
	const query = match(target)
		.with(
			{
				type: "query",
			},
			({ query }) => query,
		)
		.otherwise(() => undefined);
	const diagnostics =
		query === undefined
			? []
			: validateSelectorReferenceFn({
					config,
					selector: query.selector,
					path: [
						...path,
						"target",
						"query",
						"selector",
					],
					source,
				});
	const owners =
		query === undefined
			? selfItems
			: [
					config.itemById.get(query.selector.itemUid),
				];
	for (const owner of owners)
		if (owner !== undefined && !owner.counters?.some((counter) => counter.uid === counterUid))
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					...path,
					"counterUid",
				],
				source,
				reference: DiagnosticRecordEntityEnumSchema.enum.Counter,
				referenceId: counterUid,
				message: `Counter ${counterUid} does not exist on Item ${owner.title}.`,
			});
	return diagnostics;
};

const validateOutcomeFn = ({
	config,
	item,
	selfItems,
	drop,
	path,
	source,
}: {
	config: GameConfig;
	item: Pick<ItemSchema.Type, "conditions">;
	drop: OutcomeSchema.Type;
	selfItems: readonly ItemSchema.Type[];
	path: DiagnosticPathSchema.Type;
	source?: string;
}) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	match(drop)
		.with(
			{
				type: "move",
				target: P.nonNullable,
			},
			(drop) =>
				diagnostics.push(
					...validateSelectorReferenceFn({
						config,
						selector: drop.target,
						path: [
							...path,
							"target",
						],
						source,
					}),
				),
		)
		.with(
			{
				type: "counter",
			},
			(drop) => {
				diagnostics.push(
					...validateCounterReferenceFn({
						config,
						item,
						target: drop.target,
						selfItems,
						counterUid: drop.counterUid,
						path,
						source,
					}),
				);
			},
		)
		.with(
			{
				type: "order",
			},
			(drop) => {
				const query = match(drop.target)
					.with(
						{
							type: "query",
							query: P.select(),
						},
						(query) => query,
					)
					.with(
						{
							type: "self",
						},
						() => undefined,
					)
					.exhaustive();
				if (query !== undefined)
					diagnostics.push(
						...validateSelectorReferenceFn({
							config,
							selector: query.selector,
							path: [
								...path,
								"target",
								"query",
								"selector",
							],
							source,
						}),
					);
				const owners =
					query === undefined
						? selfItems
						: [
								config.itemById.get(query.selector.itemUid),
							];
				for (const owner of owners)
					if (
						owner !== undefined &&
						!owner.production?.lines.some(({ uid }) => uid === drop.productionUid)
					)
						diagnostics.push({
							code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							path: [
								...path,
								"productionUid",
							],
							source,
							reference: DiagnosticRecordEntityEnumSchema.enum.Production,
							referenceId: drop.productionUid,
							message: `Order Production ${drop.productionUid} does not exist on Item ${owner.title}.`,
						});
			},
		)
		.with(
			{
				type: "playlist",
				playlistUid: P.string,
			},
			(drop) => {
				if (!Object.hasOwn(config.music?.playlists ?? {}, drop.playlistUid))
					diagnostics.push({
						code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
						severity: DiagnosticSeverityEnumSchema.enum.Error,
						path: [
							...path,
							"playlistUid",
						],
						source,
						message: `Playlist outcome references missing playlist ${drop.playlistUid}.`,
						reference: DiagnosticRecordEntityEnumSchema.enum.Playlist,
						referenceId: drop.playlistUid,
					});
			},
		)
		.with(
			{
				type: "atmosphere",
			},
			(drop) => {
				if (!config.atmospheres.some(({ uid }) => uid === drop.atmosphereUid))
					diagnostics.push({
						code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
						severity: DiagnosticSeverityEnumSchema.enum.Error,
						path: [
							...path,
							"atmosphereUid",
						],
						source,
						message: `Atmosphere outcome references missing Atmosphere ${drop.atmosphereUid}.`,
						reference: DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
						referenceId: drop.atmosphereUid,
					});
			},
		)
		.with(
			{
				type: "replace",
			},
			{
				type: "item",
				subject: "item",
			},
			(outcome) => {
				if (outcome.type === "item" && outcome.target !== undefined) {
					const target = outcome.target;
					diagnostics.push(
						...validateSelectorReferenceFn({
							config,
							selector:
								target.type === "query" ? target.query.selector : target.selector,
							path: [
								...path,
								"target",
								...(target.type === "query"
									? [
											"query",
										]
									: []),
								"selector",
							],
							source,
						}),
					);
				}
				if (config.itemById.has(outcome.itemUid)) return;
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						...path,
						"itemUid",
					],
					source,
					message: `Item outcome references missing item ${outcome.itemUid}.`,
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: outcome.itemUid,
				});
			},
		)
		.otherwise(() => undefined);

	return [
		...diagnostics,
		...validateConditionReferencesFn({
			item,
			gates: readOutcomeConditionsFn(drop),
			unlock: drop.type === "lock" ? drop.unlock : undefined,
			path,
			source,
		}),
	];
};

const validateOutcomeReferencesFn = ({
	config,
	item,
	selfItems,
	outcome,
	path,
	source,
}: {
	config: GameConfig;
	item: Pick<ItemSchema.Type, "conditions">;
	outcome: OutcomeTableSchema.Type;
	selfItems: readonly ItemSchema.Type[];
	path: DiagnosticPathSchema.Type;
	source?: string;
}) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];

	for (const [setIndex, set] of readOutcomeSetsFn(outcome).entries()) {
		match(set)
			.with(
				{
					enable: P.string,
					disable: P.string,
				},
				(gates) =>
					diagnostics.push(
						...validateConditionReferencesFn({
							item,
							gates,
							path: [
								...path,
								...readOutcomeSetSourceFn(outcome, setIndex),
							],
							source,
						}),
					),
			)
			.otherwise(() => undefined);
		for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries()) {
			for (const [dropIndex, drop] of roll.outcome.entries()) {
				diagnostics.push(
					...validateOutcomeFn({
						selfItems,
						config,
						item,
						drop,
						source,
						path: [
							...path,
							...readOutcomeSetSourceFn(outcome, setIndex),
							...readOutcomeRollSourceFn(set, rollIndex),
							"outcome",
							dropIndex,
						],
					}),
				);
			}
		}
	}

	return diagnostics;
};

const validateItemLogicReferencesFn = ({
	config,
	item,
	itemUid,
	source,
}: {
	config: GameConfig;
	item: ItemSchema.Type;
	itemUid: string;
	source?: string;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const [conditionIndex, condition] of item.conditions.entries())
		for (const [setIndex, ruleSet] of condition.ruleSets.entries()) {
			for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
				if (
					isMatching(
						{
							type: "counter",
						},
						rule,
					)
				)
					diagnostics.push(
						...validateCounterReferenceFn({
							config,
							item,
							target: rule.target,
							selfItems: readItemRuleSetSubjectsFn({
								item,
								items: [
									...config.itemById.values(),
								],
								ruleSetUid: ruleSet.uid,
							}),
							counterUid: rule.counterUid,
							path: [
								"items",
								itemUid,
								"conditions",
								conditionIndex,
								"ruleSets",
								setIndex,
								"rules",
								ruleIndex,
							],
							source,
						}),
					);
				match(rule)
					.with(
						{
							type: "time-fact",
						},
						({ atmosphereUid }) => {
							if (config.atmospheres.some(({ uid }) => uid === atmosphereUid)) return;
							diagnostics.push({
								code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
								severity: DiagnosticSeverityEnumSchema.enum.Error,
								path: [
									"items",
									itemUid,
									"conditions",
									conditionIndex,
									"ruleSets",
									setIndex,
									"rules",
									ruleIndex,
									"atmosphereUid",
								],
								source,
								message: `RuleSet ${ruleSet.title} references missing Atmosphere ${atmosphereUid}.`,
								reference: DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
								referenceId: atmosphereUid,
							});
						},
					)
					.with(
						{
							type: "pattern",
						},
						(rule) => {
							for (const [cellIndex, cell] of rule.cells.entries())
								match(cell.expect)
									.with("empty", "occupied", () => undefined)
									.otherwise((selector) => {
										diagnostics.push(
											...validateSelectorReferenceFn({
												config,
												selector,
												path: [
													"items",
													itemUid,
													"conditions",
													conditionIndex,
													"ruleSets",
													setIndex,
													"rules",
													ruleIndex,
													"cells",
													cellIndex,
													"expect",
												],
												source,
											}),
										);
									});
						},
					)
					.otherwise(() => undefined);
				if (
					!isMatching(
						{
							query: P.any,
						},
						rule,
					)
				)
					continue;
				diagnostics.push(
					...validateSelectorReferenceFn({
						config,
						selector: rule.query.selector,
						path: [
							"items",
							itemUid,
							"conditions",
							conditionIndex,
							"ruleSets",
							setIndex,
							"rules",
							ruleIndex,
							"query",
							"selector",
						],
						source,
					}),
				);
			}
		}
	const conditionUids = new Set(item.conditions.map(({ uid }) => uid));
	for (const [index, alternative] of (item.artwork.alternatives ?? []).entries()) {
		if (conditionUids.has(alternative.conditionUid)) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"items",
				itemUid,
				"artwork",
				"alternatives",
				index,
				"conditionUid",
			],
			source,
			message: `Appearance ${index + 1} references missing Item-local Condition ${alternative.conditionUid}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
			referenceId: alternative.conditionUid,
		});
	}
	for (const [index, reaction] of (item.reactions ?? []).entries()) {
		if (conditionUids.has(reaction.conditionUid)) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"items",
				itemUid,
				"reactions",
				index,
				"conditionUid",
			],
			source,
			message: `Reaction ${reaction.title} references missing Item-local Condition ${reaction.conditionUid}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
			referenceId: reaction.conditionUid,
		});
	}
	for (const [counterIndex, counter] of (item.counters ?? []).entries()) {
		for (const [index, influence] of (counter.influences ?? []).entries()) {
			if (!conditionUids.has(influence.conditionUid))
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						"items",
						itemUid,
						"counters",
						counterIndex,
						"influences",
						index,
						"conditionUid",
					],
					source,
					message: `Influence ${influence.title} references missing Item-local Condition ${influence.conditionUid}.`,
					reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
					referenceId: influence.conditionUid,
				});
			const compatible = match(influence.modifier)
				.with(
					{
						type: P.union("counter-multiplier", "counter-adjustment"),
					},
					(modifier) => counter[modifier.bound] !== undefined,
				)
				.otherwise(() => false);
			if (compatible) continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.InfluenceIncompatible,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				source,
				path: [
					"items",
					itemUid,
					"counters",
					counterIndex,
					"influences",
					index,
				],
				reference: DiagnosticRecordEntityEnumSchema.enum.Influence,
				referenceId: influence.uid,
				message: `Influence ${influence.title} must change an existing bound of Counter ${counter.title}.`,
			});
		}
	}
	return diagnostics;
};

const validateItemLineUsesFn = ({
	item,
	itemUid,
	source,
}: {
	item: ItemSchema.Type;
	itemUid: string;
	source?: string;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	const definitionUids = new Set(item.lines.map(({ uid }) => uid));
	const references = [
		...(item.interactions ?? []).flatMap((interaction, interactionIndex) =>
			(
				[
					"dragged",
					"receiver",
				] as const
			).flatMap((branch) =>
				(interaction[branch] ?? []).map(({ lineUid }, index) => ({
					lineUid,
					path: [
						"items",
						itemUid,
						"interactions",
						interactionIndex,
						branch,
						index,
						"lineUid",
					] satisfies DiagnosticPathSchema.Type,
				})),
			),
		),
		...(item.reactions ?? []).flatMap(({ lines }, reactionIndex) =>
			lines.map(({ lineUid }, index) => ({
				lineUid,
				path: [
					"items",
					itemUid,
					"reactions",
					reactionIndex,
					"lines",
					index,
					"lineUid",
				] satisfies DiagnosticPathSchema.Type,
			})),
		),
		...(item.production?.lines ?? []).map((production, index) => ({
			lineUid: production.lineUid,
			path: [
				"items",
				itemUid,
				"production",
				"lines",
				index,
				"lineUid",
			] satisfies DiagnosticPathSchema.Type,
		})),
		...(
			[
				"interval",
				"lifetime",
			] as const
		).flatMap((field) =>
			(item[field]?.lines ?? []).map(({ lineUid }, index) => ({
				lineUid,
				path: [
					"items",
					itemUid,
					field,
					"lines",
					index,
					"lineUid",
				] satisfies DiagnosticPathSchema.Type,
			})),
		),
	];
	for (const reference of references) {
		if (definitionUids.has(reference.lineUid)) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: reference.path,
			source,
			message: `Item ${item.title} references missing local Line ${reference.lineUid}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Line,
			referenceId: reference.lineUid,
		});
	}
	for (const [index, production] of (item.production?.lines ?? []).entries()) {
		for (const field of ProductionConditionFields) {
			if (item.conditions.some(({ uid }) => uid === production[field])) continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					"items",
					itemUid,
					"production",
					"lines",
					index,
					field,
				],
				source,
				message: `Production ${production.uid} ${field} references missing Condition ${production[field]}.`,
				reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
				referenceId: production[field],
			});
		}
		for (const [influenceIndex, influence] of (production.influences ?? []).entries()) {
			const influencePath = [
				"items",
				itemUid,
				"production",
				"lines",
				index,
				"influences",
				influenceIndex,
			];
			if (!item.conditions.some(({ uid }) => uid === influence.conditionUid))
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						...influencePath,
						"conditionUid",
					],
					source,
					message: `Influence ${influence.title} references missing Item-local Condition ${influence.conditionUid}.`,
					reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
					referenceId: influence.conditionUid,
				});
			if (
				isMatching(
					{
						modifier: {
							type: P.union("duration-multiplier", "duration-adjustment"),
						},
					},
					influence,
				)
			)
				continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.InfluenceIncompatible,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				source,
				path: influencePath,
				reference: DiagnosticRecordEntityEnumSchema.enum.Influence,
				referenceId: influence.uid,
				message: `Production ${production.uid} requires a duration Influence; ${influence.title} changes a Counter bound.`,
			});
		}
	}

	return diagnostics;
};

/** Space supplies local definitions and query targets, never an Item-shaped subject. */
const validateSpaceReferencesFn = ({
	config,
	space,
	path,
	source,
}: {
	readonly config: GameConfig;
	readonly space: SpaceSchema.Type;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	const missingFn = (
		reference: DiagnosticRecordEntityEnumSchema.Type,
		referenceId: string,
		relativePath: DiagnosticPathSchema.Type,
	) =>
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				...path,
				...relativePath,
			],
			source,
			reference,
			referenceId,
			message: `Space ${space.title} references missing ${reference} ${referenceId}.`,
		});
	const conditionFn = (uid: string, relativePath: DiagnosticPathSchema.Type) => {
		if (!space.conditions.some((entry) => entry.uid === uid))
			missingFn(DiagnosticRecordEntityEnumSchema.enum.Condition, uid, relativePath);
	};
	for (const [conditionIndex, condition] of space.conditions.entries())
		for (const [setIndex, set] of condition.ruleSets.entries())
			for (const [ruleIndex, rule] of set.rules.entries()) {
				const rulePath = [
					...path,
					"conditions",
					conditionIndex,
					"ruleSets",
					setIndex,
					"rules",
					ruleIndex,
				];
				match(rule)
					.with(
						{
							type: "time-fact",
						},
						({ atmosphereUid }) => {
							if (!config.atmospheres.some(({ uid }) => uid === atmosphereUid))
								missingFn(
									DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
									atmosphereUid,
									[
										"conditions",
										conditionIndex,
										"ruleSets",
										setIndex,
										"rules",
										ruleIndex,
										"atmosphereUid",
									],
								);
						},
					)
					.with(
						{
							type: "counter",
						},
						(rule) =>
							diagnostics.push(
								...validateCounterReferenceFn({
									config,
									target: rule.target,
									counterUid: rule.counterUid,
									path: rulePath,
									source,
								}),
							),
					)
					.with(
						{
							type: "range",
						},
						({ query }) =>
							diagnostics.push(
								...validateSelectorReferenceFn({
									config,
									selector: query.selector,
									path: [
										...rulePath,
										"query",
										"selector",
									],
									source,
								}),
							),
					)
					.with(
						{
							type: "pattern",
						},
						({ cells }) => {
							for (const [cellIndex, cell] of cells.entries())
								match(cell.expect)
									.with("empty", "occupied", () => undefined)
									.otherwise((selector) =>
										diagnostics.push(
											...validateSelectorReferenceFn({
												config,
												selector,
												path: [
													...rulePath,
													"cells",
													cellIndex,
													"expect",
												],
												source,
											}),
										),
									);
						},
					)
					.otherwise(() => undefined);
			}
	const references = [
		...(space.reactions ?? []).flatMap((reaction, index) => {
			conditionFn(reaction.conditionUid, [
				"reactions",
				index,
				"conditionUid",
			]);
			return reaction.lines.map((reference, lineIndex) => ({
				...reference,
				path: [
					"reactions",
					index,
					"lines",
					lineIndex,
					"lineUid",
				],
			}));
		}),
		...(
			[
				"interval",
				"lifetime",
			] as const
		).flatMap((type) =>
			(space[type]?.lines ?? []).map((reference, index) => ({
				...reference,
				path: [
					type,
					"lines",
					index,
					"lineUid",
				],
			})),
		),
	];
	for (const reference of references)
		if (!space.lines.some(({ uid }) => uid === reference.lineUid))
			missingFn(
				DiagnosticRecordEntityEnumSchema.enum.Line,
				reference.lineUid,
				reference.path,
			);
	for (const [lineIndex, line] of space.lines.entries()) {
		const linePath = [
			...path,
			"lines",
			lineIndex,
		];
		for (const field of LineConditionFields)
			conditionFn(line[field], [
				"lines",
				lineIndex,
				field,
			]);
		for (const [inputIndex, input] of line.input.entries()) {
			const inputPath = [
				...linePath,
				"input",
				inputIndex,
			];
			diagnostics.push(
				...match(input)
					.with(
						{
							type: "materials",
						},
						({ query }) =>
							validateSelectorReferenceFn({
								config,
								selector: query.selector,
								path: [
									...inputPath,
									"query",
									"selector",
								],
								source,
							}),
					)
					.with(
						{
							type: "counter",
						},
						(input) =>
							validateCounterReferenceFn({
								config,
								target: input.target,
								counterUid: input.counterUid,
								path: inputPath,
								source,
							}),
					)
					.exhaustive(),
			);
		}
		if (line.outcome === undefined) continue;
		diagnostics.push(
			...validateOutcomeReferencesFn({
				config,
				item: space,
				selfItems: [],
				outcome: line.outcome,
				path: [
					...linePath,
					"outcome",
				],
				source,
			}),
		);
	}
	for (const reference of readAuthoredSpaceReferencesFn(space))
		if (!config.spaces.some(({ uid }) => uid === reference.spaceUid))
			missingFn(
				DiagnosticRecordEntityEnumSchema.enum.Space,
				reference.spaceUid,
				reference.path,
			);
	return diagnostics;
};

export namespace validateConfigReferencesFn {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/** Validates explicit canonical references across a completed config. */
export const validateConfigReferencesFn = ({
	config,
	provenance,
}: validateConfigReferencesFn.Props) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	const materialUids = new Set(config.materials.map(({ uid }) => uid));
	for (const usage of readMaterialUsagesFn(config)) {
		if (usage.kind !== "atmosphere" || materialUids.has(usage.materialUid)) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: usage.path,
			source: provenance.atmospheres,
			message: `Atmosphere ${usage.title} references missing Material ${usage.materialUid}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Material,
			referenceId: usage.materialUid,
		});
	}
	if (!config.start.initialSpaceUids.includes(config.start.currentSpaceUid)) {
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.StartInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"start",
				"currentSpaceUid",
			],
			source: provenance.start,
			message: `Initial space ${config.start.currentSpaceUid} must have an assigned space before building.`,
			failureTag: "InitialSpaceUnassigned",
		});
	}

	if (!config.spaces.some(({ uid }) => uid === config.start.currentSpaceUid))
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"start",
				"currentSpaceUid",
			],
			source: provenance.start,
			message: `Start references missing Space ${config.start.currentSpaceUid}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Space,
			referenceId: config.start.currentSpaceUid,
		});

	for (const [spaceIndex, space] of (config.spaces ?? []).entries()) {
		diagnostics.push(
			...validateSpaceReferencesFn({
				config,
				space,
				path: [
					"spaces",
					spaceIndex,
				],
				source: provenance.spaces,
			}),
		);
		if (!config.atmospheres.some(({ uid }) => uid === space.atmosphereUid))
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					"spaces",
					spaceIndex,
					"atmosphereUid",
				],
				source: provenance.spaces,
				message: `Space ${space.title} references missing Atmosphere ${space.atmosphereUid}.`,
				reference: DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
				referenceId: space.atmosphereUid,
			});
		for (const [cellIndex, cell] of space.board.entries()) {
			if (config.itemById.get(cell.itemUid) !== undefined) continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					"spaces",
					spaceIndex,
					"board",
					cellIndex,
					"itemUid",
				],
				source: provenance.spaces,
				message: `Space ${space.title} references missing item ${cell.itemUid}.`,
				reference: DiagnosticRecordEntityEnumSchema.enum.Item,
				referenceId: cell.itemUid,
			});
		}
	}

	for (const [index, spaceUid] of config.start.initialSpaceUids.entries()) {
		if (config.spaces?.some((space) => space.uid === spaceUid)) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"start",
				"initialSpaceUids",
				index,
			],
			source: provenance.start,
			message: `Start references missing Space ${spaceUid}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Space,
			referenceId: spaceUid,
		});
	}

	for (const [itemUid, item] of config.itemById) {
		const source = provenance.itemSourceById.get(itemUid);
		const artworkMaterials = [
			{
				materialUid: item.artwork.materialUid,
				path: [
					"artwork",
					"materialUid",
				],
			},
			...(item.artwork.alternatives ?? []).map((alternative, index) => ({
				materialUid: alternative.materialUid,
				path: [
					"artwork",
					"alternatives",
					index,
					"materialUid",
				],
			})),
		];
		for (const { materialUid, path } of artworkMaterials) {
			if (materialUids.has(materialUid)) continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					"items",
					itemUid,
					...path,
				],
				source,
				message: `Item ${item.title} references missing Material ${materialUid}.`,
				reference: DiagnosticRecordEntityEnumSchema.enum.Material,
				referenceId: materialUid,
			});
		}
		diagnostics.push(
			...validateItemLogicReferencesFn({
				config,
				item,
				itemUid,
				source,
			}),
		);
		diagnostics.push(
			...validateItemLineUsesFn({
				item,
				itemUid,
				source,
			}),
		);
		for (const reference of readAuthoredSpaceReferencesFn(item)) {
			if (config.spaces?.some(({ uid }) => uid === reference.spaceUid)) continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					"items",
					itemUid,
					...reference.path,
				],
				source,
				message: `Item references missing space ${reference.spaceUid}.`,
				reference: DiagnosticRecordEntityEnumSchema.enum.Space,
				referenceId: reference.spaceUid,
			});
		}
		for (const [interactionIndex, interaction] of (item.interactions ?? []).entries()) {
			diagnostics.push(
				...validateSelectorReferenceFn({
					config,
					selector: interaction.selector,
					path: [
						"items",
						itemUid,
						"interactions",
						interactionIndex,
						"selector",
					],
					source,
				}),
			);
		}

		const lines = readItemLineEntriesFn({
			itemUid,
			item,
		});
		for (const line of lines) {
			diagnostics.push(
				...validateLineReferencesFn({
					config,
					item,
					line: line.line,
					path: line.path,
					source,
				}),
			);
		}

		const outputs = readItemOutcomeEntriesFn({
			itemUid,
			item,
		});
		for (const outcome of outputs) {
			diagnostics.push(
				...validateOutcomeReferencesFn({
					config,
					item,
					outcome: outcome.outcome,
					selfItems: readItemLineSubjectsFn({
						item,
						lineUid: outcome.lineUid,
						items: [
							...config.itemById.values(),
						],
					}),
					path: outcome.path,
					source,
				}),
			);
		}
	}

	return diagnostics;
};
