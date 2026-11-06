import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readReactionLineEntriesFn } from "~/reaction/fn/readReactionLineEntriesFn";
import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import { readSpaceOutcomeEntriesFn } from "~/space/fn/readSpaceOutcomeEntriesFn";
import { readTimerLineEntriesFn } from "~/item-schedule/fn/readTimerLineEntriesFn";
import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readItemConditionSubjectsFn } from "~/item-definition/fn/readItemConditionSubjectsFn";
import { readAuthoredSpaceReferencesFn } from "~/game-config-validation/fn/readAuthoredSpaceReferencesFn";
import { isMatching, match, P } from "ts-pattern";

import type { RuleSchema } from "~/rule/schema/RuleSchema";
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
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { readInteractionSubjectsFn } from "~/item-definition/fn/readInteractionSubjectsFn";
import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import type { ExactItemTargetSchema } from "~/item-query/schema/ExactItemTargetSchema";

import { readItemLineEntriesFn } from "./readItemLineEntriesFn";
import { readItemOutcomeEntriesFn } from "./readItemOutcomeEntriesFn";

const validateAtmospherePointReferenceFn = ({
	config,
	rule,
	path,
	source,
}: {
	readonly config: GameConfig;
	readonly rule: Extract<
		RuleSchema.Type,
		{
			type: "atmosphere-point";
		}
	>;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
}): GameDiagnosticsSchema.Type => {
	const { atmosphereUid, pointUid } = rule;
	const atmosphere = config.atmospheres.find(({ uid }) => uid === atmosphereUid);
	if (atmosphere?.lighting.frames.some(({ uid }) => uid === pointUid)) return [];
	const reference =
		atmosphere === undefined
			? {
					field: "atmosphereUid",
					kind: DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
					uid: atmosphereUid,
					message: `Atmosphere Point Rule references missing Atmosphere ${atmosphereUid}.`,
				}
			: {
					field: "pointUid",
					kind: DiagnosticRecordEntityEnumSchema.enum.AtmospherePoint,
					uid: pointUid,
					message: `Atmosphere Point Rule references missing point ${pointUid} in Atmosphere ${atmosphereUid}.`,
				};
	return [
		{
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				...path,
				reference.field,
			],
			source,
			message: reference.message,
			reference: reference.kind,
			referenceId: reference.uid,
		},
	];
};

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
	inputDiagnostics.push(
		...validateOutcomeContextFn({
			plan: line.outcome,
			path: [
				...path,
				"outcome",
			],
			source,
			requiresOrdinaryContext,
			targetSelfUse,
		}),
	);
	return inputDiagnostics;
};

const validateOutcomeContextFn = ({
	plan,
	path,
	source,
	requiresOrdinaryContext,
	targetSelfUse = false,
}: {
	readonly plan: OutcomePlanSchema.Type | undefined;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
	readonly requiresOrdinaryContext: boolean;
	readonly targetSelfUse?: boolean;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	if (requiresOrdinaryContext || targetSelfUse) {
		for (const [setIndex, set] of readOutcomeSetsFn(plan).entries())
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
					diagnostics.push({
						code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
						issueCode: "invalid-line-context",
						severity: DiagnosticSeverityEnumSchema.enum.Error,
						source,
						path: [
							...path,
							...readOutcomeSetSourceFn(plan, setIndex),
							...readOutcomeRollSourceFn(set, rollIndex),
							"outcome",
							outcomeIndex,
							"destination",
							"owner",
						],
						message: requiresOrdinaryContext
							? "Inventory owner interaction-target requires an Apply/Receive action with an exact interaction target."
							: "Drop Self into its own Inventory is invalid: Target-branch Self is already the interaction-target owner.",
					});
				}
	}
	return diagnostics;
};

const validateConditionReferencesFn = ({
	label = "Outcome",
	item,
	available,
	unlock,
	path,
	source,
}: {
	item: Pick<ItemSchema.Type, "conditions">;
	available?: string;
	unlock?: string;
	label?: string;
	path: DiagnosticPathSchema.Type;
	source?: string;
}): GameDiagnosticsSchema.Type =>
	[
		...(available === undefined
			? []
			: [
					{
						field: "available",
						uid: available,
					},
				]),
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

const validateCounterOwnersFn = ({
	owners,
	counterUid,
	path,
	source,
}: {
	readonly owners: readonly (ItemSchema.Type | undefined)[];
	readonly counterUid: string;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
}): GameDiagnosticsSchema.Type =>
	owners.flatMap((owner) =>
		owner === undefined || owner.counters?.some(({ uid }) => uid === counterUid)
			? []
			: [
					{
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
					},
				],
	);

/** Input and Outcome references may explicitly select a different definition. */
const validateCounterReferenceFn = ({
	config,
	selfItems = [],
	target,
	counterUid,
	path,
	source,
}: {
	readonly config: GameConfig;
	readonly selfItems?: readonly ItemSchema.Type[];
	readonly target: ExactItemTargetSchema.Type;
	readonly counterUid: string;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
}): GameDiagnosticsSchema.Type => {
	const targetItemUid = match(target)
		.with(
			{
				type: "query",
			},
			({ itemUid }) => itemUid,
		)
		.otherwise(() => undefined);
	const diagnostics =
		targetItemUid === undefined
			? []
			: validateSelectorReferenceFn({
					config,
					selector: {
						type: "item",
						itemUid: targetItemUid,
					},
					path: [
						...path,
						"target",
					],
					source,
				});
	const owners =
		targetItemUid === undefined
			? selfItems
			: [
					config.itemById.get(targetItemUid),
				];
	diagnostics.push(
		...validateCounterOwnersFn({
			owners,
			counterUid,
			path,
			source,
		}),
	);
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
				const targetItemUid =
					drop.target.type === "query" ? drop.target.itemUid : undefined;
				if (targetItemUid !== undefined)
					diagnostics.push(
						...validateSelectorReferenceFn({
							config,
							selector: {
								type: "item",
								itemUid: targetItemUid,
							},
							path: [
								...path,
								"target",
							],
							source,
						}),
					);
				const owners =
					targetItemUid === undefined
						? selfItems
						: [
								config.itemById.get(targetItemUid),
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
				if (
					outcome.type === "item" &&
					outcome.target !== undefined &&
					outcome.target.type !== "position"
				) {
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
			available: drop.available,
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
	outcome: OutcomePlanSchema.Type | DirectOutcomeSequenceSchema.Type;
	selfItems: readonly ItemSchema.Type[];
	path: DiagnosticPathSchema.Type;
	source?: string;
}) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];

	for (const [setIndex, set] of readOutcomeSetsFn(outcome).entries()) {
		diagnostics.push(
			...validateConditionReferencesFn({
				item,
				available: match(set)
					.with(
						{
							available: P.string,
						},
						({ available }) => available,
					)
					.otherwise(() => undefined),
				path: [
					...path,
					...readOutcomeSetSourceFn(outcome, setIndex),
				],
				source,
			}),
		);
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
		for (const { node: rule, path: nodePath } of readConditionNodesFn(condition.root)) {
			if (
				isMatching(
					{
						type: "counter",
					},
					rule,
				)
			)
				diagnostics.push(
					...validateCounterOwnersFn({
						owners: readItemConditionSubjectsFn({
							item,
							items: [
								...config.itemById.values(),
							],
							conditionUid: condition.uid,
						}),
						counterUid: rule.counterUid,
						path: [
							"items",
							itemUid,
							"conditions",
							conditionIndex,
							...nodePath,
						],
						source,
					}),
				);
			match(rule)
				.with(
					{
						type: "atmosphere-point",
					},
					(rule) =>
						diagnostics.push(
							...validateAtmospherePointReferenceFn({
								config,
								rule,
								path: [
									"items",
									itemUid,
									"conditions",
									conditionIndex,
									...nodePath,
								],
								source,
							}),
						),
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
												...nodePath,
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
						...nodePath,
						"query",
						"selector",
					],
					source,
				}),
			);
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
		for (const bound of [
			"min",
			"max",
		] as const) {
			for (const [index, influence] of (counter[bound]?.influences ?? []).entries()) {
				if (conditionUids.has(influence.conditionUid)) continue;
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						"items",
						itemUid,
						"counters",
						counterIndex,
						bound,
						"influences",
						index,
						"conditionUid",
					],
					source,
					message: `Influence ${influence.title} references missing Item-local Condition ${influence.conditionUid}.`,
					reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
					referenceId: influence.conditionUid,
				});
			}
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
	for (const { line, available, path } of [
		...readReactionLineEntriesFn(item),
		...readTimerLineEntriesFn(item),
	])
		diagnostics.push(
			...validateConditionReferencesFn({
				item,
				available,
				label: `Line use ${line.uid}`,
				path: [
					"items",
					itemUid,
					...path,
				],
				source,
			}),
		);
	for (const [index, interaction] of (item.interactions ?? []).entries()) {
		const path: DiagnosticPathSchema.Type = [
			"items",
			itemUid,
			"interactions",
			index,
		];
		diagnostics.push(
			...validateConditionReferencesFn({
				item,
				available: interaction.available,
				label: `Interaction ${interaction.uid}`,
				path,
				source,
			}),
		);
		for (const branch of [
			"dragged",
			"receiver",
		] as const)
			for (const [candidateIndex, { uid, available }] of readInteractionLinesFn(
				interaction[branch],
			).entries())
				diagnostics.push(
					...validateConditionReferencesFn({
						item,
						available,
						label: `Line use ${uid}`,
						path: [
							...path,
							branch,
							candidateIndex,
						],
						source,
					}),
				);
	}
	for (const [index, production] of (item.production?.lines ?? []).entries()) {
		diagnostics.push(
			...validateConditionReferencesFn({
				item,
				available: production.available,
				label: `Production ${production.uid}`,
				path: [
					"items",
					itemUid,
					"production",
					"lines",
					index,
				],
				source,
			}),
		);
		if (
			production.visible !== undefined &&
			!item.conditions.some(({ uid }) => uid === production.visible)
		) {
			const field = "visible";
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
		for (const [influenceIndex, influence] of (
			production.runtimeMs.influences ?? []
		).entries()) {
			const influencePath = [
				"items",
				itemUid,
				"production",
				"lines",
				index,
				"runtimeMs",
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
	const conditionFn = (uid: string | undefined, relativePath: DiagnosticPathSchema.Type) => {
		if (uid === undefined) return;
		if (!space.conditions.some((entry) => entry.uid === uid))
			missingFn(DiagnosticRecordEntityEnumSchema.enum.Condition, uid, relativePath);
	};
	for (const [conditionIndex, condition] of space.conditions.entries())
		for (const { node: rule, path: nodePath } of readConditionNodesFn(condition.root)) {
			const rulePath = [
				...path,
				"conditions",
				conditionIndex,
				...nodePath,
			];
			match(rule)
				.with(
					{
						type: "atmosphere-point",
					},
					(rule) =>
						diagnostics.push(
							...validateAtmospherePointReferenceFn({
								config,
								rule,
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
	for (const [index, reaction] of (space.reactions ?? []).entries())
		conditionFn(reaction.conditionUid, [
			"reactions",
			index,
			"conditionUid",
		]);
	for (const { path, available } of [
		...readReactionLineEntriesFn(space),
		...readTimerLineEntriesFn(space),
	])
		conditionFn(available, [
			...path,
			"available",
		]);
	for (const { line, path: bodyPath } of readSpaceLineEntriesFn(space)) {
		const linePath = [
			...path,
			...bodyPath,
		];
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
	}
	for (const entry of readSpaceOutcomeEntriesFn(space)) {
		diagnostics.push(
			...validateOutcomeReferencesFn({
				config,
				item: space,
				selfItems: [],
				outcome: entry.outcome,
				path: [
					...path,
					...entry.path,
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

const validateItemOutcomeReferencesFn = ({
	config,
	items,
	item,
	itemUid,
	source,
}: {
	readonly config: GameConfig;
	readonly items: readonly ItemSchema.Type[];
	readonly item: ItemSchema.Type;
	readonly itemUid: string;
	readonly source?: string;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const { line, outcome, path, interaction } of readItemOutcomeEntriesFn({
		itemUid,
		item,
	})) {
		if (line === undefined)
			diagnostics.push(
				...validateOutcomeContextFn({
					plan: outcome,
					path: [
						...path,
					],
					source,
					requiresOrdinaryContext: interaction === undefined,
					targetSelfUse: interaction?.branch === "receiver",
				}),
			);
		const selfItems = match({
			interaction,
			line,
		})
			.with(
				{
					interaction: P.nonNullable,
				},
				({ interaction }) =>
					readInteractionSubjectsFn({
						item,
						items,
						interaction: interaction.rule,
						branch: interaction.branch,
					}),
			)
			.with(
				{
					line: P.nonNullable,
				},
				({ line }) =>
					readItemLineSubjectsFn({
						item,
						items,
						lineUid: line.uid,
					}),
			)
			.otherwise(() => [
				item,
			]);
		diagnostics.push(
			...validateOutcomeReferencesFn({
				config,
				item,
				outcome,
				selfItems,
				path: [
					...path,
				],
				source,
			}),
		);
	}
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

	const items = [
		...config.itemById.values(),
	];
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

		diagnostics.push(
			...validateItemOutcomeReferencesFn({
				config,
				items,
				item,
				itemUid,
				source,
			}),
		);
	}

	return diagnostics;
};
