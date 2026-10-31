import { readGraphSpaceDestinationIdFn } from "~/graph/fn/readGraphSpaceDestinationIdFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { isMatching, match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphFacts } from "~/graph/type/GraphFacts";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeConditionsSchema } from "~/outcome/schema/OutcomeConditionsSchema";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { ProductionConditionFields } from "~/production/constant/ProductionConditionFields";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";

type Source = readonly (string | number)[];

const orderFn = (
	a: {
		readonly id: string;
	},
	b: {
		readonly id: string;
	},
) => {
	if (a.id === b.id) return 0;
	return a.id < b.id ? -1 : 1;
};

/** Compiles occurrences, never availability: even impossible guards and zero-chance rolls are facts. */
export const compileGraphFactsFn = (config: GameConfig): GraphFacts => {
	const nodes = new Map<string, GraphNode>();
	const spaces = new Map(
		(config.spaces ?? []).map((space) => [
			space.uid,
			space,
		]),
	);
	const atmospheres = new Map(
		config.atmospheres.map((entry, index) => [
			entry.uid,
			{
				entry,
				index,
			},
		]),
	);
	const operations: GraphOperation[] = [];
	const operationById = new Map<string, GraphOperation>();
	const operationFn = (operation: GraphOperation) => {
		operations.push(operation);
		operationById.set(operation.id, operation);
	};
	const edges: GraphEdge[] = [];
	const nodeFn = (kind: GraphNode["kind"], key: string, source: Source): string => {
		const id = kind === "start" ? "start" : `${kind}:${key}`;
		if (nodes.has(id)) return id;
		const base = {
			id,
			kind,
			source,
		};
		const node = match(kind)
			.returnType<GraphNode>()
			.with("playlist", () => {
				const uid = key === "global" ? undefined : key.slice("named:".length);
				const playlists = config.music?.playlists;
				const playlist =
					uid !== undefined && playlists !== undefined && Object.hasOwn(playlists, uid)
						? playlists[uid]
						: undefined;
				return {
					...base,
					title:
						uid === undefined
							? "Global playlist"
							: (playlist?.title ?? "Playlist not found."),
					missing: uid !== undefined && playlist === undefined,
					source:
						uid === undefined
							? [
									"music",
									"playlist",
								]
							: [
									"music",
									"playlists",
									uid,
								],
				};
			})
			.with("item", () => {
				const item = config.itemById.get(key);
				return {
					...base,
					title: item?.title ?? key,
					missing: item === undefined,
					source:
						item === undefined
							? source
							: [
									"items",
									key,
								],
					...(item?.lifetime === undefined
						? {}
						: {
								lifetimeSeconds: item.lifetime.durationMs / 1000,
							}),
					...(item?.interval === undefined
						? {}
						: {
								intervalSeconds: item.interval.intervalMs / 1000,
							}),
				};
			})
			.with("space", () => {
				const space = spaces.get(key);
				return {
					...base,
					title: space?.title ?? key,
					missing: space === undefined,
				};
			})
			.with("atmosphere", () => {
				const atmosphere = atmospheres.get(key);
				return {
					...base,
					title: atmosphere?.entry.title ?? key,
					missing: atmosphere === undefined,
					source:
						atmosphere === undefined
							? source
							: [
									"atmospheres",
									atmosphere.index,
								],
				};
			})
			.with("ruleset", () => {
				const index = config.ruleSets.findIndex(({ uid }) => uid === key);
				const entry = config.ruleSets[index];
				return {
					...base,
					title: entry?.title ?? key,
					missing: entry === undefined,
					source:
						entry === undefined
							? source
							: [
									"ruleSets",
									index,
								],
				};
			})
			.with("condition", () => {
				const index = config.conditions.findIndex(({ uid }) => uid === key);
				const entry = config.conditions[index];
				return {
					...base,
					title: entry?.title ?? key,
					missing: entry === undefined,
					source:
						entry === undefined
							? source
							: [
									"conditions",
									index,
								],
				};
			})
			.with("influence", () => {
				const index = config.influences.findIndex(({ uid }) => uid === key);
				const entry = config.influences[index];
				return {
					...base,
					title: entry?.title ?? key,
					missing: entry === undefined,
					source:
						entry === undefined
							? source
							: [
									"influences",
									index,
								],
				};
			})
			.with("destination", () => {
				const inventorySpaceUid = key.startsWith("inventory:") ? key.slice(10) : undefined;
				const inventorySpace =
					inventorySpaceUid === undefined ? undefined : spaces.get(inventorySpaceUid);
				return {
					...base,
					title: match({
						key,
						inventorySpaceUid,
					})
						.with(
							{
								inventorySpaceUid: P.string,
							},
							({ inventorySpaceUid }) =>
								`Inventory · ${inventorySpace?.title ?? inventorySpaceUid}`,
						)
						.with(
							{
								key: "previous",
							},
							() => "Previous Space",
						)
						.otherwise(({ key }) => `Space ${key}`),
					missing: inventorySpaceUid !== undefined && inventorySpace === undefined,
					...(inventorySpaceUid === undefined
						? {}
						: {
								spaceUid: inventorySpaceUid,
							}),
				};
			})
			.with("start", () => ({
				...base,
				title: key,
				missing: false,
			}))
			.exhaustive();
		nodes.set(id, node);
		return id;
	};
	const edgeFn = (
		from: string,
		to: string,
		kind: GraphEdge["kind"],
		source: Source,
		operationId?: string,
		annotations: GraphEdge["annotations"] = {},
	) => {
		// JSON tuples avoid collisions between legal UIDs, separators and authored array indices.
		const operation = operationId === undefined ? undefined : operationById.get(operationId);
		const executionSource = operation?.kind === "line" ? operation.executionSource : undefined;
		const isExecutionReference =
			executionSource !== undefined &&
			executionSource.every((part, index) => source[index] === part);
		let localSource: Source = source;
		if (operation !== undefined) localSource = source.slice(operation.source.length);
		if (isExecutionReference)
			localSource = [
				"execution",
				...source.slice(executionSource.length),
			];

		edges.push({
			id: JSON.stringify([
				operationId ?? "config",
				localSource,
				kind,
			]),
			from,
			to,
			kind,
			source,
			operationId,
			annotations,
		});
	};

	const destinationNodeFn = (destination: SpaceDestinationSchema.Type) => {
		const id = readGraphSpaceDestinationIdFn(destination);
		return id.startsWith("space:")
			? {
					kind: "space" as const,
					key: id.slice("space:".length),
				}
			: {
					kind: "destination" as const,
					key: id.slice("destination:".length),
				};
	};
	const destinationFn = (destination: SpaceDestinationSchema.Type, source: Source): string => {
		const { kind, key } = destinationNodeFn(destination);
		return nodeFn(kind, key, source);
	};

	const inventorySpaceFn = (
		spaceUid: string,
		source: Source,
		operationId: string,
		annotations: GraphEdge["annotations"],
	) => {
		// The authored occurrence names a recipe; this edge does not produce a live room.
		edgeFn(
			nodeFn("destination", `inventory:${spaceUid}`, source),
			nodeFn("space", spaceUid, source),
			"inventory-space",
			source,
			operationId,
			annotations,
		);
	};
	const outcomeConditionsFn = (
		owner: string,
		operationId: string,
		gates: OutcomeConditionsSchema.Type,
		path: Source,
		kind: "outcome-set-condition" | "outcome-condition",
		annotations: GraphEdge["annotations"],
	) => {
		for (const outcomeConditionField of OutcomeConditionFields) {
			const source = [
				...path,
				outcomeConditionField,
			];
			edgeFn(
				owner,
				nodeFn("condition", gates[outcomeConditionField], source),
				kind,
				source,
				operationId,
				{
					...annotations,
					outcomeConditionField,
				},
			);
		}
	};
	const outcomeFn = (
		owner: string,
		operationId: string,
		table: OutcomeTableSchema.Type | undefined,
		path: Source,
		itemKind: GraphEdge["kind"],
	) => {
		for (const [setIndex, set] of (table ?? []).entries()) {
			const setPath = [
				...path,
				setIndex,
			];
			const setAnnotations = {
				setId: JSON.stringify([
					operationId,
					"set",
					setIndex,
				]),
				setIndex,
				setWeight: set.weight,
				alternative: (table?.length ?? 0) > 1,
			};
			outcomeConditionsFn(
				owner,
				operationId,
				set,
				setPath,
				"outcome-set-condition",
				setAnnotations,
			);
			for (const [rollIndex, roll] of set.roll.entries()) {
				const rollPath = [
					...setPath,
					"roll",
					rollIndex,
				];
				const rollAnnotations = {
					...setAnnotations,
					rollId: JSON.stringify([
						operationId,
						"set",
						setIndex,
						"roll",
						rollIndex,
					]),
					rollIndex,
					rollType: roll.type,
					chance: roll.type === "chance" ? roll.chance : undefined,
				};
				for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
					const outcomePath = [
						...rollPath,
						"outcome",
						outcomeIndex,
					];
					const annotations = {
						...rollAnnotations,
						outcomeIndex,
						outcome,
						boardLocal: match(outcome)
							.with(
								{
									type: P.union("move", "stack", "restore", "remove"),
								},
								() => true,
							)
							.with(
								{
									type: "item",
								},
								({ spaceUid }) => spaceUid === undefined,
							)
							.with(
								{
									type: "space-reset",
								},
								({ targetSpaceUid }) => targetSpaceUid === undefined,
							)
							.otherwise(() => false),
					};
					const target = match(outcome)
						.with(
							{
								type: "stack",
							},
							({ itemUid }) => ({
								kind: "item" as const,
								key: itemUid,
								field: "itemUid",
								edgeKind: "stack-outcome" as const,
							}),
						)
						.with(
							{
								type: "restore",
							},
							() => ({
								kind: "item" as const,
								key: owner.slice("item:".length),
								field: "type",
								edgeKind: "restore-outcome" as const,
							}),
						)
						.with(
							{
								type: "remove",
							},
							() => ({
								kind: "item" as const,
								key: owner.slice("item:".length),
								field: "type",
								edgeKind: "remove-outcome" as const,
							}),
						)
						.with(
							{
								type: "playlist",
							},
							({ playlistUid }) => ({
								kind: "playlist" as const,
								key: playlistUid === undefined ? "global" : `named:${playlistUid}`,
								field: "playlistUid",
								edgeKind: "playlist-outcome" as const,
							}),
						)
						.with(
							{
								type: "move",
							},
							() => ({
								kind: "item" as const,
								key: owner.slice("item:".length),
								field: "distance",
								edgeKind: "move-outcome" as const,
							}),
						)
						.with(
							{
								type: "item",
							},
							({ itemUid }) => ({
								kind: "item" as const,
								key: itemUid,
								field: "itemUid",
								edgeKind: itemKind,
							}),
						)
						.with(
							{
								type: "space",
							},
							({ space }) => ({
								...destinationNodeFn(space),
								field: "space",
								edgeKind: "space-outcome" as const,
							}),
						)
						.with(
							{
								type: "space-reset",
							},
							({ spaceUid }) => ({
								kind: "space" as const,
								key: spaceUid,
								field: "spaceUid",
								edgeKind: "space-reset-outcome" as const,
							}),
						)
						.exhaustive();
					const source = [
						...outcomePath,
						target.field,
						...(outcome.type === "space" && typeof outcome.space === "object"
							? [
									"spaceUid",
								]
							: []),
					];
					edgeFn(
						owner,
						nodeFn(target.kind, target.key, source),
						target.edgeKind,
						source,
						operationId,
						annotations,
					);
					if (
						outcome.type === "space" &&
						outcome.space !== "previous" &&
						outcome.space.type === "inventory"
					)
						inventorySpaceFn(outcome.space.spaceUid, source, operationId, annotations);
					if (outcome.type === "item" && outcome.spaceUid !== undefined)
						edgeFn(
							owner,
							nodeFn("space", outcome.spaceUid, [
								...outcomePath,
								"spaceUid",
							]),
							"item-space",
							[
								...outcomePath,
								"spaceUid",
							],
							operationId,
							annotations,
						);
					if (outcome.type === "space-reset" && outcome.targetSpaceUid !== undefined)
						edgeFn(
							owner,
							nodeFn("space", outcome.targetSpaceUid, [
								...outcomePath,
								"targetSpaceUid",
							]),
							"space-reset-target",
							[
								...outcomePath,
								"targetSpaceUid",
							],
							operationId,
							annotations,
						);

					outcomeConditionsFn(
						owner,
						operationId,
						outcome,
						outcomePath,
						"outcome-condition",
						{
							...rollAnnotations,
							outcomeIndex,
						},
					);
				}
			}
		}
	};
	/** Emits one authored use; collection order and candidate-pool selection are separate concerns. */
	const compileLineUseFactsFn = ({
		item,
		line,
		execution,
		source,
		owner,
		base,
	}: {
		item: ItemSchema.Type;
		line: LineSchema.Type;
		execution: ItemLineUse | undefined;
		source: Source;
		owner: string;
		base: Source;
	}) => {
		const id = JSON.stringify([
			execution === undefined ? "line" : "line-execution",
			execution?.uid ?? line.uid,
		]);
		const executionSource = match(execution)
			.returnType<Source | undefined>()
			.with(undefined, () => undefined)
			.with(
				{
					type: "production",
				},
				(execution) => [
					...base,
					"production",
					"lines",
					(item.production?.lines ?? []).findIndex(
						({ uid }) => uid === execution.sourceUid,
					),
				],
			)
			.otherwise((execution) => [
				...base,
				execution.type,
				"lines",
				(item[execution.type]?.lines ?? []).findIndex(
					({ lineUid }) => lineUid === line.uid,
				),
			]);

		operationFn({
			id,
			owner,
			kind: "line",
			source,
			data: line,
			execution,
			executionSource,
		});
		for (const [inputIndex, input] of line.input.entries()) {
			const inputPath = [
				...source,
				"input",
				inputIndex,
			];
			const annotations = {
				input,
				inputIndex,
				boardLocal: true,
			};
			const selectorRef = [
				...inputPath,
				"query",
				"selector",
				"itemUid",
			];
			edgeFn(
				nodeFn("item", input.query.selector.itemUid, selectorRef),
				owner,
				input.type === "materials" ? "line-material" : "line-unit-selector",
				selectorRef,
				id,
				annotations,
			);
			if (input.units !== undefined) {
				const ref = [
					...inputPath,
					"units",
					"from",
				];
				const payer =
					input.units.from === "self"
						? owner
						: nodeFn("item", input.query.selector.itemUid, ref);
				edgeFn(payer, owner, "line-unit-cost", ref, id, annotations);
			}
		}
		for (const conditionField of LineConditionFields) {
			const conditionSource = [
				...source,
				conditionField,
			];
			edgeFn(
				owner,
				nodeFn("condition", line[conditionField], conditionSource),
				"line-condition",
				conditionSource,
				id,
				{
					conditionField,
				},
			);
		}
		if (execution?.type === "production" && executionSource !== undefined)
			for (const conditionField of ProductionConditionFields) {
				const conditionSource = [
					...executionSource,
					conditionField,
				];
				edgeFn(
					owner,
					nodeFn("condition", execution[conditionField], conditionSource),
					"line-condition",
					conditionSource,
					id,
					{
						conditionField,
					},
				);
			}

		for (const [influenceIndex, influenceUid] of (execution?.influences ?? []).entries()) {
			const influenceSource = [
				...(executionSource ?? source),
				"influences",
				influenceIndex,
			];
			edgeFn(
				owner,
				nodeFn("influence", influenceUid, influenceSource),
				"line-influence",
				influenceSource,
				id,
				{
					influenceIndex,
				},
			);
		}
		outcomeFn(
			owner,
			id,
			line.outcome,
			[
				...source,
				"outcome",
			],
			"line-item-outcome",
		);
	};
	const compileItemLineFactsFn = (item: ItemSchema.Type, owner: string, base: Source) => {
		const executions = readItemLineUsesFn({
			item,
		});
		for (const [lineIndex, line] of item.lines.entries()) {
			const source = [
				...base,
				"lines",
				lineIndex,
			];
			const uses = executions.filter((execution) => execution.lineUid === line.uid);
			for (const execution of uses.length === 0
				? [
						undefined,
					]
				: uses)
				compileLineUseFactsFn({
					item,
					line,
					execution,
					source,
					owner,
					base,
				});
		}
	};

	const compileItemMergeFactsFn = (item: ItemSchema.Type, owner: string, base: Source) => {
		for (const [mergeIndex, merge] of (item.merge ?? []).entries()) {
			const source = [
				...base,
				"merge",
				mergeIndex,
			];
			const id = JSON.stringify([
				owner,
				"merge",
				mergeIndex,
			]);
			operationFn({
				id,
				owner,
				kind: "merge",
				source,
				data: merge,
			});
			const role = merge.action === "space" ? "receiver" : "source";
			const targetRole = merge.action === "space" ? "receiver" : "target";
			const targetPath = [
				...source,
				"target",
				"itemUid",
			];
			const target =
				merge.action === "space" ? owner : nodeFn("item", merge.target.itemUid, targetPath);
			if (merge.action === "space") {
				const ref = [
					...source,
					"space",
					...(typeof merge.space === "object"
						? [
								"spaceUid",
							]
						: []),
				];
				edgeFn(owner, destinationFn(merge.space, ref), "merge-space", ref, id, {
					role,
				});
				if (merge.space !== "previous" && merge.space.type === "inventory")
					inventorySpaceFn(merge.space.spaceUid, ref, id, {
						role,
					});
			} else {
				edgeFn(owner, target, "merge-target", targetPath, id, {
					role: "target",
					boardLocal: true,
				});
				if (merge.action === "spend")
					edgeFn(
						owner,
						owner,
						"merge-source-spend",
						[
							...source,
							"action",
						],
						id,
						{
							role: "source",
							boardLocal: true,
						},
					);
			}
			if (merge.effect === "spend" || merge.effect === "restore")
				edgeFn(
					owner,
					target,
					merge.effect === "spend" ? "merge-target-spend" : "merge-restore",
					[
						...source,
						"effect",
					],
					id,
					{
						role: targetRole,
						boardLocal: true,
					},
				);
			if (merge.effect === "replace" || merge.effect === "stack") {
				const ref = [
					...source,
					"result",
				];
				edgeFn(
					owner,
					nodeFn("item", merge.result, ref),
					merge.effect === "stack" ? "merge-stack" : "merge-replacement",
					ref,
					id,
					{
						role: targetRole,
						boardLocal: true,
					},
				);
				if (merge.action !== "space")
					edgeFn(
						target,
						nodeFn("item", merge.result, ref),
						merge.effect === "stack"
							? "merge-target-stack"
							: "merge-target-replacement",
						ref,
						id,
						{
							role: "target",
							boardLocal: true,
						},
					);
			}

			outcomeFn(
				owner,
				id,
				merge.outcome,
				[
					...source,
					"outcome",
				],
				"merge-item-outcome",
			);
		}
	};
	const compileItemScheduleFactsFn = (item: ItemSchema.Type, owner: string, base: Source) => {
		if (item.units !== undefined) {
			const source = [
				...base,
				"units",
			];
			const id = JSON.stringify([
				owner,
				"depletion",
			]);
			operationFn({
				id,
				owner,
				source,
				kind: "depletion",
				data: item.units,
			});
		}
		if (item.lifetime !== undefined) {
			const source = [
				...base,
				"lifetime",
			];
			const id = JSON.stringify([
				owner,
				"lifetime",
			]);
			operationFn({
				id,
				owner,
				source,
				kind: "lifetime",
				data: item.lifetime,
			});
		}
		if (item.interval !== undefined) {
			operationFn({
				id: JSON.stringify([
					owner,
					"interval",
				]),
				owner,
				source: [
					...base,
					"interval",
				],
				kind: "interval",
				data: item.interval,
			});
		}
	};
	for (const key of Array.from(config.itemById.keys()).sort())
		nodeFn("item", key, [
			"items",
			key,
		]);
	for (const [index, space] of (config.spaces ?? []).entries())
		nodeFn("space", space.uid, [
			"spaces",
			index,
		]);
	for (const [index, atmosphere] of config.atmospheres.entries())
		nodeFn("atmosphere", atmosphere.uid, [
			"atmospheres",
			index,
		]);
	for (const [index, ruleSet] of config.ruleSets.entries()) {
		const owner = nodeFn("ruleset", ruleSet.uid, [
			"ruleSets",
			index,
		]);
		for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
			if (
				!isMatching(
					{
						query: P.any,
					},
					rule,
				)
			)
				continue;
			const source = [
				"ruleSets",
				index,
				"rules",
				ruleIndex,
				"query",
				"selector",
				"itemUid",
			];
			edgeFn(
				owner,
				nodeFn("item", rule.query.selector.itemUid, source),
				"rule-reference",
				source,
				undefined,
				{
					condition: rule,
					not: rule.not,
					boardLocal: rule.query.distance !== "spaces",
				},
			);
		}
	}
	for (const [index, condition] of config.conditions.entries()) {
		const owner = nodeFn("condition", condition.uid, [
			"conditions",
			index,
		]);
		for (const [referenceIndex, reference] of condition.ruleSets.entries()) {
			const source = [
				"conditions",
				index,
				"ruleSets",
				referenceIndex,
				"ruleSetUid",
			];
			edgeFn(
				owner,
				nodeFn("ruleset", reference.ruleSetUid, source),
				"condition-ruleset",
				source,
				undefined,
				{
					not: reference.not,
				},
			);
		}
	}
	for (const [index, influence] of config.influences.entries()) {
		const owner = nodeFn("influence", influence.uid, [
			"influences",
			index,
		]);
		const source = [
			"influences",
			index,
			"conditionUid",
		];
		edgeFn(
			owner,
			nodeFn("condition", influence.conditionUid, source),
			"influence-condition",
			source,
		);
	}
	for (const uid of Object.keys(config.music?.playlists ?? {}).sort())
		nodeFn("playlist", `named:${uid}`, [
			"music",
			"playlists",
			uid,
		]);
	for (const [key, item] of Array.from(config.itemById.entries()).sort(([left], [right]) => {
		if (left < right) return -1;
		if (left > right) return 1;
		return 0;
	})) {
		const owner = `item:${key}`;
		const base = [
			"items",
			key,
		];
		compileItemLineFactsFn(item, owner, base);
		compileItemMergeFactsFn(item, owner, base);
		compileItemScheduleFactsFn(item, owner, base);
	}
	for (const [index, space] of (config.spaces ?? []).entries()) {
		const atmosphereSource = [
			"spaces",
			index,
			"atmosphereUid",
		];
		edgeFn(
			`space:${space.uid}`,
			nodeFn("atmosphere", space.atmosphereUid, atmosphereSource),
			"space-atmosphere",
			atmosphereSource,
		);
		for (const [cellIndex, cell] of space.board.entries()) {
			const source = [
				"spaces",
				index,
				"board",
				cellIndex,
				"itemUid",
			];
			edgeFn(
				`space:${space.uid}`,
				nodeFn("item", cell.itemUid, source),
				"space-item",
				source,
				undefined,
				{
					position: {
						x: cell.x,
						y: cell.y,
					},
				},
			);
		}
	}
	nodeFn("start", "Start", [
		"start",
	]);
	edgeFn(
		"start",
		nodeFn("space", config.start.currentSpaceUid, [
			"start",
			"currentSpaceUid",
		]),
		"start-space",
		[
			"start",
			"currentSpaceUid",
		],
		undefined,
		{
			role: "current",
		},
	);
	for (const [index, spaceUid] of config.start.initialSpaceUids.entries()) {
		const source = [
			"start",
			"initialSpaceUids",
			index,
		];
		edgeFn("start", nodeFn("space", spaceUid, source), "start-space", source, undefined, {
			role: "assignment",
		});
	}

	return {
		nodes: [
			...nodes.values(),
		].sort(orderFn),
		operations: operations.sort(orderFn),
		edges: edges.sort(orderFn),
	};
};
