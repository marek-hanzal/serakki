import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readAuthoredSpaceReferencesFn } from "~/game-config-validation/fn/readAuthoredSpaceReferencesFn";
import { isMatching, match, P } from "ts-pattern";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { GameSourceProvenance } from "~/game-config-diagnostic/type/GameSourceProvenance";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { readInteractionSubjectsFn } from "~/item-definition/fn/readInteractionSubjectsFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

import { readItemLineEntriesFn } from "./readItemLineEntriesFn";
import { readItemOutcomeEntriesFn } from "./readItemOutcomeEntriesFn";

const validateAtmospherePhaseReferenceFn = ({
	config,
	rule,
	path,
	source,
}: {
	readonly config: GameConfig;
	readonly rule: Extract<
		RuleSchema.Type,
		{
			type: "atmosphere-phase";
		}
	>;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
}): GameDiagnosticsSchema.Type => {
	const { atmosphereUid, phaseUid } = rule;
	const atmosphere = config.atmospheres.find(({ uid }) => uid === atmosphereUid);

	const reference = match({
		atmosphere,
		phaseUid,
	})
		.with(
			{
				atmosphere: undefined,
			},
			() => ({
				field: "atmosphereUid",
				kind: DiagnosticRecordEntityEnumSchema.enum.Atmosphere,
				uid: atmosphereUid,
				message: `Atmosphere Rule references missing Atmosphere ${atmosphereUid}.`,
			}),
		)
		.with(
			{
				atmosphere: P.nonNullable,
				phaseUid: P.number,
			},
			({ atmosphere, phaseUid }) =>
				atmosphere.lighting.phases.some(({ uid }) => uid === phaseUid)
					? undefined
					: {
							field: "phaseUid",
							kind: DiagnosticRecordEntityEnumSchema.enum.AtmospherePhase,
							uid: phaseUid,
							message: `Atmosphere Rule references missing phase ${phaseUid} in Atmosphere ${atmosphereUid}.`,
						},
		)
		.otherwise(() => undefined);
	if (reference === undefined) return [];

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
	groups,
	selector,
	path,
	source,
}: {
	config: GameConfig;
	groups: ReadonlySet<IdSchema.Type>;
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
			({ groupUid }) => ({
				exists: groups.has(groupUid),
				field: "groupUid",
				type: DiagnosticRecordEntityEnumSchema.enum.Group,
				id: groupUid,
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
	groups,
	line,
	path,
	source,
}: {
	config: GameConfig;
	groups: ReadonlySet<IdSchema.Type>;
	line: ProductionLineSchema.Type;
	path: DiagnosticPathSchema.Type;
	source?: string;
}) => {
	const inputDiagnostics = line.input.flatMap(({ query }, inputIndex) =>
		validateSelectorReferenceFn({
			config,
			groups,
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
	);
	inputDiagnostics.push(
		...validateOutcomeContextFn({
			plan: line.outcome,
			path: [
				...path,
				"outcome",
			],
			source,
			requiresOrdinaryContext: true,
			targetSelfUse: false,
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

const validateAvailableConditionReferenceFn = ({
	label = "Outcome",
	item,
	available,
	path,
	source,
}: {
	item: Pick<ItemSchema.Type, "conditions">;
	available?: IdSchema.Type;
	label?: string;
	path: DiagnosticPathSchema.Type;
	source?: string;
}): GameDiagnosticsSchema.Type => {
	if (available === undefined || item.conditions.some(({ uid }) => uid === available)) return [];
	return [
		{
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				...path,
				"available",
			],
			source,
			message: `${label} available references missing Condition ${available}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
			referenceId: available,
		},
	];
};

const validateCounterReferenceFn = ({
	config,
	counterUid,
	path,
	source,
}: {
	readonly config: GameConfig;
	readonly counterUid: IdSchema.Type;
	readonly path: DiagnosticPathSchema.Type;
	readonly source?: string;
}): GameDiagnosticsSchema.Type =>
	config.counters.some(({ uid }) => uid === counterUid)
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
					message: `Counter ${counterUid} does not exist in the project catalog.`,
				},
			];

const validateOutcomeFn = ({
	config,
	groups,
	item,
	selfItems,
	drop,
	path,
	source,
}: {
	config: GameConfig;
	groups: ReadonlySet<IdSchema.Type>;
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
						groups,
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
				type: P.union("counter", "counter-transfer"),
			},
			(drop) => {
				diagnostics.push(
					...validateCounterReferenceFn({
						config,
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
				const targetItemUid = match(drop.target)
					.with(
						{
							type: "query",
							itemUid: P.select(),
						},
						(itemUid) => itemUid,
					)
					.with(
						{
							type: "self",
						},
						() => undefined,
					)
					.exhaustive();
				if (targetItemUid !== undefined)
					diagnostics.push(
						...validateSelectorReferenceFn({
							config,
							groups,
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
				playlistUid: P.number,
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
		...validateAvailableConditionReferenceFn({
			item,
			available: drop.available,
			path,
			source,
		}),
	];
};

const validateOutcomeReferencesFn = ({
	config,
	groups,
	item,
	selfItems,
	outcome,
	path,
	source,
}: {
	config: GameConfig;
	groups: ReadonlySet<IdSchema.Type>;
	item: Pick<ItemSchema.Type, "conditions">;
	outcome: OutcomePlanSchema.Type;
	selfItems: readonly ItemSchema.Type[];
	path: DiagnosticPathSchema.Type;
	source?: string;
}) => {
	const diagnostics = validateAvailableConditionReferenceFn({
		item,
		available: match(outcome)
			.with(
				{
					type: "roll-set",
					available: P.number,
				},
				({ available }) => available,
			)
			.otherwise(() => undefined),
		path,
		source,
	});

	for (const [setIndex, set] of readOutcomeSetsFn(outcome).entries()) {
		diagnostics.push(
			...validateAvailableConditionReferenceFn({
				item,
				available: match(set)
					.with(
						{
							available: P.number,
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
						groups,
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
	groups,
	item,
	itemUid,
	source,
}: {
	config: GameConfig;
	groups: ReadonlySet<IdSchema.Type>;
	item: ItemSchema.Type;
	itemUid: IdSchema.Type;
	source?: string;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const [index, initial] of (item.counters ?? []).entries()) {
		for (const issue of validateCounterReferenceFn({
			config,
			counterUid: initial.uid,
			path: [
				"items",
				String(itemUid),
				"counters",
				index,
			],
			source,
		}))
			diagnostics.push({
				...issue,
				path: [
					"items",
					String(itemUid),
					"counters",
					index,
					"uid",
				],
			});
	}
	for (const [conditionIndex, condition] of item.conditions.entries()) {
		for (const { node: rule, path: nodePath } of readConditionNodesFn(condition.root)) {
			if (
				isMatching(
					{
						type: P.union("counter", "has-counter"),
					},
					rule,
				)
			) {
				diagnostics.push(
					...validateCounterReferenceFn({
						config,
						counterUid: rule.counterUid,
						path: [
							"items",
							String(itemUid),
							"conditions",
							conditionIndex,
							...nodePath,
						],
						source,
					}),
				);
			}
			match(rule)
				.with(
					{
						type: "atmosphere-phase",
					},
					(rule) =>
						diagnostics.push(
							...validateAtmospherePhaseReferenceFn({
								config,
								rule,
								path: [
									"items",
									String(itemUid),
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
								.with("empty", () => undefined)
								.otherwise((selector) => {
									diagnostics.push(
										...validateSelectorReferenceFn({
											config,
											groups,
											selector,
											path: [
												"items",
												String(itemUid),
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
					groups,
					selector: rule.query.selector,
					path: [
						"items",
						String(itemUid),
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
	}
	const conditionUids = new Set(item.conditions.map(({ uid }) => uid));
	for (const [index, alternative] of (item.artwork.alternatives ?? []).entries()) {
		if (conditionUids.has(alternative.conditionUid)) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"items",
				String(itemUid),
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
	return diagnostics;
};

const validateItemProductionsFn = ({
	item,
	itemUid,
	source,
}: {
	item: ItemSchema.Type;
	itemUid: IdSchema.Type;
	source?: string;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];

	for (const [index, production] of (item.production?.lines ?? []).entries()) {
		diagnostics.push(
			...validateAvailableConditionReferenceFn({
				item,
				available: production.available,
				label: `Production ${production.uid}`,
				path: [
					"items",
					String(itemUid),
					"production",
					"lines",
					index,
				],
				source,
			}),
		);
		for (const field of [
			"runWhile",
			"visible",
		] as const) {
			const conditionUid = production[field];
			if (
				conditionUid === undefined ||
				item.conditions.some(({ uid }) => uid === conditionUid)
			)
				continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					"items",
					String(itemUid),
					"production",
					"lines",
					index,
					field,
				],
				source,
				message: `Production ${production.uid} ${field} references missing Condition ${conditionUid}.`,
				reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
				referenceId: conditionUid,
			});
		}
	}

	return diagnostics;
};

const validateItemOutcomeReferencesFn = ({
	config,
	groups,
	items,
	item,
	itemUid,
	source,
}: {
	readonly config: GameConfig;
	readonly groups: ReadonlySet<IdSchema.Type>;
	readonly items: readonly ItemSchema.Type[];
	readonly item: ItemSchema.Type;
	readonly itemUid: IdSchema.Type;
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
			.otherwise(() => [
				item,
			]);
		diagnostics.push(
			...validateOutcomeReferencesFn({
				config,
				groups,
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

const validateGroupMembershipReferencesFn = ({
	items,
	groups,
	provenance,
}: {
	readonly items: readonly ItemSchema.Type[];
	readonly groups: ReadonlySet<IdSchema.Type>;
	readonly provenance: GameSourceProvenance;
}): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const item of items) {
		for (const [index, groupUid] of (item.groups ?? []).entries()) {
			if (groups.has(groupUid)) continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path: [
					"items",
					String(item.uid),
					"groups",
					index,
				],
				source: provenance.itemSourceById.get(item.uid),
				message: `Item ${item.uid} references missing Group ${groupUid}.`,
				reference: DiagnosticRecordEntityEnumSchema.enum.Group,
				referenceId: groupUid,
			});
		}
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
	const defaultPlaylistUid = config.music?.defaultPlaylistUid;
	if (
		defaultPlaylistUid !== undefined &&
		!Object.hasOwn(config.music?.playlists ?? {}, defaultPlaylistUid)
	)
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"music",
				"defaultPlaylistUid",
			],
			source: provenance.music,
			message: `Default Music references missing playlist ${defaultPlaylistUid}.`,
			reference: DiagnosticRecordEntityEnumSchema.enum.Playlist,
			referenceId: defaultPlaylistUid,
		});
	const items = [
		...config.itemById.values(),
	];
	const groups = new Set(config.groups.map(({ uid }) => uid));
	diagnostics.push(
		...validateGroupMembershipReferencesFn({
			items,
			groups,
			provenance,
		}),
	);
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
					String(itemUid),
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
				groups,
				item,
				itemUid,
				source,
			}),
		);
		diagnostics.push(
			...validateItemProductionsFn({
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
					String(itemUid),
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
					groups,
					selector: interaction.selector,
					path: [
						"items",
						String(itemUid),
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
					groups,
					line: line.line,
					path: line.path,
					source,
				}),
			);
		}

		diagnostics.push(
			...validateItemOutcomeReferencesFn({
				config,
				groups,
				items,
				item,
				itemUid,
				source,
			}),
		);
	}

	return diagnostics;
};
