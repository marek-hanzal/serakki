import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readGraphInfluenceIdFn } from "~/graph/fn/readGraphInfluenceIdFn";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import { readItemRuleSetSubjectsFn } from "~/item-definition/fn/readItemRuleSetSubjectsFn";
import { readGraphSpaceDestinationIdFn } from "~/graph/fn/readGraphSpaceDestinationIdFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { isMatching, match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphFacts } from "~/graph/type/GraphFacts";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { GraphLineUse } from "~/graph/type/GraphLineUse";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

type Source = readonly (string | number)[];
type DefinitionOwner =
	| {
			readonly kind: "item";
			readonly definition: ItemSchema.Type;
	  }
	| {
			readonly kind: "space";
			readonly definition: SpaceSchema.Type;
	  };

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

const readSpaceLineUsesFn = (space: SpaceSchema.Type): readonly GraphLineUse.Space[] => {
	const uses: GraphLineUse.Space[] = [];
	for (const type of [
		"interval",
		"lifetime",
	] as const)
		for (const reference of space[type]?.lines ?? [])
			uses.push({
				ownerKind: "space",
				...match(type)
					.with("interval", () => ({
						type: "interval" as const,
						trigger: "clock-interval" as const,
					}))
					.with("lifetime", () => ({
						type: "lifetime" as const,
						trigger: "space-lifetime" as const,
					}))
					.exhaustive(),
				uid: readItemLineUseUidFn({
					type,
					uid: reference.lineUid,
				}),
				lineUid: reference.lineUid,
				sourceUid: reference.lineUid,
				weight: reference.weight,
				available: reference.available,
			});
	for (const reaction of space.reactions ?? [])
		for (const reference of reaction.lines)
			uses.push({
				ownerKind: "space",
				type: "reaction",
				trigger: "condition",
				uid: readItemLineUseUidFn({
					type: "reaction",
					uid: reaction.uid,
					lineUid: reference.lineUid,
				}),
				lineUid: reference.lineUid,
				sourceUid: reaction.uid,
				weight: reference.weight,
				available: reference.available,
				conditionUid: reaction.conditionUid,
				reactionTitle: reaction.title,
			});
	return uses;
};

/** Compiles occurrences, never availability: even impossible guards and zero-chance rolls are facts. */
export const compileGraphFactsFn = (config: GameConfig): GraphFacts => {
	const nodes = new Map<string, GraphNode>();
	const items = [
		...config.itemById.values(),
	];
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
	const nodeFn = (
		kind: Exclude<GraphNode["kind"], "ruleset" | "condition" | "influence" | "counter">,
		key: string,
		source: Source,
	): string => {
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
					...(space?.lifetime === undefined
						? {}
						: {
								lifetimeSeconds: space.lifetime.durationMs / 1000,
							}),
					...(space?.interval === undefined
						? {}
						: {
								intervalSeconds: space.interval.intervalMs / 1000,
							}),
				};
			})
			.with("material", () => {
				const index = config.materials.findIndex((entry) => entry.uid === key);
				const material = config.materials[index];
				return {
					...base,
					title: material?.title ?? key,
					missing: material === undefined,
					source:
						material === undefined
							? source
							: [
									"materials",
									index,
								],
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
	const selectorNodesFn = (selector: SelectorSchema.Type, source: Source): readonly string[] =>
		match(selector)
			.with(
				{
					type: "item",
				},
				({ itemUid }) => [
					nodeFn("item", itemUid, source),
				],
			)
			.with(
				{
					type: P.union("group", "any"),
				},
				() =>
					selectItemsFn({
						items,
						selector,
					}).map(({ uid }) => nodeFn("item", uid, source)),
			)
			.exhaustive();
	const selectorSourceFn = (selector: SelectorSchema.Type, source: Source): Source =>
		match(selector)
			.with(
				{
					type: "any",
				},
				() => source,
			)
			.with(
				{
					type: "item",
				},
				() => [
					...source,
					"itemUid",
				],
			)
			.with(
				{
					type: "group",
				},
				() => [
					...source,
					"group",
				],
			)
			.exhaustive();
	const logicNodeFn = (
		kind: "ruleset" | "condition" | "counter",
		ownerUid: string,
		uid: string,
		source: Source,
		ownerKind: "item" | "space" = "item",
	): string => {
		const identity =
			ownerKind === "space"
				? {
						ownerSpaceUid: ownerUid,
					}
				: {
						ownerItemUid: ownerUid,
					};
		const id = readGraphLogicIdFn({
			kind,
			...identity,
			uid,
		});
		if (nodes.has(id)) return id;
		const field = {
			ruleset: "ruleSets",
			condition: "conditions",
			counter: "counters",
		}[kind];
		const item = ownerKind === "item" ? config.itemById.get(ownerUid) : undefined;
		const definition = ownerKind === "space" ? spaces.get(ownerUid) : item;
		const entries = match(kind)
			.with("ruleset", () => definition?.conditions.flatMap(({ ruleSets }) => ruleSets))
			.with("condition", () => definition?.conditions)
			.with("counter", () => item?.counters)
			.exhaustive();
		const index = entries?.findIndex((entry) => entry.uid === uid) ?? -1;
		const entry = entries?.[index];
		const conditionIndex =
			definition?.conditions.findIndex(({ ruleSets }) =>
				ruleSets.some((group) => group.uid === uid),
			) ?? -1;
		const ruleSetIndex =
			definition?.conditions[conditionIndex]?.ruleSets.findIndex(
				(group) => group.uid === uid,
			) ?? -1;
		nodes.set(id, {
			id,
			kind,
			...identity,
			localUid: uid,
			title: entry?.title ?? uid,
			missing: entry === undefined,
			source:
				entry === undefined
					? source
					: [
							...(ownerKind === "space"
								? [
										"spaces",
										(config.spaces ?? []).findIndex(
											(space) => space.uid === ownerUid,
										),
									]
								: [
										"items",
										ownerUid,
									]),
							...(kind === "ruleset"
								? [
										"conditions",
										conditionIndex,
										"ruleSets",
										ruleSetIndex,
									]
								: [
										field,
										index,
									]),
						],
		});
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
		// Candidate uses share their Reaction header's trigger, independent of pool position.
		const executionRoot = match(operation)
			.with(
				{
					kind: "line",
					execution: {
						type: P.union("reaction", "interaction"),
					},
				},
				({ executionSource }) =>
					executionSource?.every((part, index) => source[index] === part)
						? executionSource
						: executionSource?.slice(0, -2),
			)
			.with(
				{
					kind: "line",
				},
				({ executionSource }) => executionSource,
			)
			.otherwise(() => undefined);
		const isExecutionReference =
			executionRoot !== undefined &&
			executionRoot.every((part, index) => source[index] === part);
		let localSource: Source = source;
		if (operation !== undefined) localSource = source.slice(operation.source.length);
		if (isExecutionReference)
			localSource = [
				"execution",
				...source.slice(executionRoot.length),
			];

		// Embedded changes retain identity when either the consumer or its Influence list moves.
		if (kind === "influence-condition")
			localSource = [
				from,
				"conditionUid",
			];
		if (kind === "line-influence" || kind === "counter-influence")
			localSource = [
				to,
			];

		edges.push({
			id: JSON.stringify([
				operationId ?? "config",
				localSource,
				kind,
				// Selector and interaction Self expansion keep each concrete namespace distinct.
				...(annotations.selector?.type === "group" ||
				annotations.selector?.type === "any" ||
				kind === "rule-counter" ||
				isMatching(
					{
						kind: "line",
						execution: {
							type: "interaction",
						},
					},
					operation,
				)
					? [
							from,
							to,
						]
					: []),
			]),
			from,
			to,
			kind,
			source,
			operationId,
			annotations,
		});
	};

	const influenceNodeFn = (
		ownerItemUid: string,
		consumer: NonNullable<GraphNode["influenceConsumer"]>,
		influence: InfluenceSchema.Type,
		source: Source,
	): string => {
		const id = readGraphInfluenceIdFn({
			ownerItemUid,
			consumer,
			uid: influence.uid,
		});
		nodes.set(id, {
			id,
			kind: "influence",
			title: influence.title,
			ownerItemUid,
			localUid: influence.uid,
			influenceConsumer: consumer,
			missing: false,
			source,
		});
		const conditionSource = [
			...source,
			"conditionUid",
		];
		edgeFn(
			id,
			logicNodeFn("condition", ownerItemUid, influence.conditionUid, conditionSource),
			"influence-condition",
			conditionSource,
		);
		return id;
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
	const outcomeConditionFn = (
		owner: string,
		operationId: string,
		conditionUid: string | undefined,
		path: Source,
		kind: "outcome-set-condition" | "outcome-condition",
		annotations: GraphEdge["annotations"],
	) => {
		if (conditionUid === undefined) return;
		const source = [
			...path,
			"available",
		];
		edgeFn(
			owner,
			logicNodeFn(
				"condition",
				owner.slice(owner.startsWith("space:") ? "space:".length : "item:".length),
				conditionUid,
				source,
				owner.startsWith("space:") ? "space" : "item",
			),
			kind,
			source,
			operationId,
			{
				...annotations,
				outcomeConditionField: "available",
			},
		);
	};
	/** Target references are distinct from the spawned definition and keep their own selector provenance. */
	const dropTargetFn = (
		owner: string,
		operationId: string,
		target: DropTargetSchema.Type,
		outcomePath: Source,
		annotations: GraphEdge["annotations"],
	) => {
		const selector = target.type === "query" ? target.query.selector : target.selector;
		const targetPath = [
			...outcomePath,
			"target",
			...(target.type === "query"
				? [
						"query",
					]
				: []),
			"selector",
		];
		const targetSource = selectorSourceFn(selector, targetPath);
		for (const node of selectorNodesFn(selector, targetSource))
			edgeFn(owner, node, "drop-target", targetSource, operationId, {
				...annotations,
				selector,
			});
		if (target.type === "space") {
			const spaceSource = [
				...outcomePath,
				"target",
				"spaceUid",
			];
			edgeFn(
				owner,
				nodeFn("space", target.spaceUid, spaceSource),
				"item-space",
				spaceSource,
				operationId,
				annotations,
			);
		}
	};
	/** Projects one leaf; table/roll iteration owns its exact authored provenance. */
	const compileOutcomeLeafFn = ({
		owner,
		operationId,
		outcome,
		outcomePath,
		itemKind,
		selfSubjects,
		rollAnnotations,
		outcomeIndex,
	}: {
		readonly owner: string;
		readonly operationId: string;
		readonly outcome: OutcomeSchema.Type;
		readonly outcomePath: Source;
		readonly itemKind: GraphEdge["kind"];
		readonly selfSubjects: readonly string[];
		readonly rollAnnotations: GraphEdge["annotations"];
		readonly outcomeIndex: number;
	}) => {
		if (outcome.type === "time") {
			outcomeConditionFn(
				owner,
				operationId,
				outcome.available,
				outcomePath,
				"outcome-condition",
				{
					...rollAnnotations,
					outcomeIndex,
				},
			);
			return;
		}
		const annotations = {
			...rollAnnotations,
			outcomeIndex,
			outcome,
			boardLocal: match(outcome)
				.with(
					{
						type: P.union("atmosphere", "order", "move", "remove", "replace"),
					},
					() => true,
				)
				.with(
					{
						type: "counter",
					},
					() => true,
				)
				.with(
					{
						type: "item",
					},
					({ destination, target }) =>
						destination === undefined && target?.type !== "space",
				)
				.with(
					{
						type: "space-reset",
					},
					({ targetSpaceUid }) => targetSpaceUid === undefined,
				)
				.otherwise(() => false),
		};
		if (
			isMatching(
				{
					type: "move",
					target: P.nonNullable,
				},
				outcome,
			)
		) {
			const ref = selectorSourceFn(outcome.target, [
				...outcomePath,
				"target",
			]);
			for (const target of selectorNodesFn(outcome.target, ref))
				edgeFn(owner, target, "move-target", ref, operationId, {
					...annotations,
					selector: outcome.target,
				});
		}
		const target = match(outcome)
			.with(
				{
					type: "lock",
					unlock: P.string,
				},
				({ unlock }) => ({
					kind: "condition" as const,
					ownerUid: owner.slice(
						owner.startsWith("space:") ? "space:".length : "item:".length,
					),
					ownerKind: owner.startsWith("space:") ? ("space" as const) : ("item" as const),
					key: unlock,
					field: "unlock",
					edgeKind: "lock-unlock-condition" as const,
				}),
			)
			.with(
				{
					type: "item",
					subject: "self",
				},
				() => ({
					kind: "item" as const,
					key: owner.slice("item:".length),
					field: "subject",
					edgeKind: "self-drop-outcome" as const,
				}),
			)
			.with(
				{
					type: "order",
				},
				({ target }) => ({
					kind: "item" as const,
					key: match(target)
						.with(
							{
								type: "self",
							},
							() => owner.slice("item:".length),
						)
						.with(
							{
								type: "query",
								query: {
									selector: {
										itemUid: P.select(),
									},
								},
							},
							(itemUid) => itemUid,
						)
						.exhaustive(),
					field: "productionUid",
					edgeKind: "order-outcome" as const,
				}),
			)
			.with(
				{
					type: "counter",
				},
				({ target, counterUid }) => ({
					kind: "counter" as const,
					ownerItemUid: match(target)
						.with(
							{
								type: "self",
							},
							() => owner.slice("item:".length),
						)
						.with(
							{
								type: "query",
							},
							({ query }) => query.selector.itemUid,
						)
						.exhaustive(),
					key: counterUid,
					field: "counterUid",
					edgeKind: "counter-outcome" as const,
				}),
			)
			.with(
				{
					type: "replace",
				},
				({ itemUid }) => ({
					kind: "item" as const,
					key: itemUid,
					field: "itemUid",
					edgeKind: "replace-outcome" as const,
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
					type: "atmosphere",
				},
				({ atmosphereUid }) => ({
					kind: "atmosphere" as const,
					key: atmosphereUid,
					field: "atmosphereUid",
					edgeKind: "atmosphere-outcome" as const,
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
					field: "type",
					edgeKind: "move-outcome" as const,
				}),
			)
			.with(
				{
					type: "item",
					subject: "item",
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
			.with(
				{
					type: "lock",
				},
				() => undefined,
			)
			.exhaustive();
		if (target === undefined) {
			outcomeConditionFn(
				owner,
				operationId,
				outcome.available,
				outcomePath,
				"outcome-condition",
				{
					...rollAnnotations,
					outcomeIndex,
				},
			);
			return;
		}
		const source = [
			...outcomePath,
			target.field,
			...match(outcome)
				.with(
					{
						type: "space",
						space: {
							spaceUid: P.string,
						},
					},
					() => [
						"spaceUid",
					],
				)
				.otherwise(() => []),
		];
		const mutatesSelf =
			isMatching(
				{
					type: P.union("move", "remove"),
				},
				outcome,
			) ||
			isMatching(
				{
					type: "item",
					subject: "self",
				},
				outcome,
			) ||
			isMatching(
				{
					type: P.union("counter", "order"),
					target: {
						type: "self",
					},
				},
				outcome,
			);
		const edgeTargets = mutatesSelf
			? selfSubjects.map((subject) =>
					target.kind === "counter"
						? {
								...target,
								ownerItemUid: subject.slice("item:".length),
							}
						: {
								...target,
								key: subject.slice("item:".length),
							},
				)
			: [
					target,
				];
		for (const edgeTarget of edgeTargets)
			edgeFn(
				owner,
				match(edgeTarget)
					.with(
						{
							kind: "condition",
						},
						({ ownerUid, ownerKind, key }) =>
							logicNodeFn("condition", ownerUid, key, source, ownerKind),
					)
					.with(
						{
							kind: "counter",
						},
						({ ownerItemUid, key }) =>
							logicNodeFn("counter", ownerItemUid, key, source),
					)
					.otherwise(({ kind, key }) => nodeFn(kind, key, source)),
				edgeTarget.edgeKind,
				source,
				operationId,
				annotations,
			);
		if (
			isMatching(
				{
					type: "space",
					space: {
						type: "inventory",
					},
				},
				outcome,
			)
		)
			inventorySpaceFn(outcome.space.spaceUid, source, operationId, annotations);
		if (
			isMatching(
				{
					type: "item",
					destination: P.not(undefined),
				},
				outcome,
			)
		) {
			const ref = [
				...outcomePath,
				"destination",
				...match(outcome.destination)
					.with(
						{
							spaceUid: P.string,
						},
						() => [
							"spaceUid",
						],
					)
					.otherwise(() => []),
			];
			edgeFn(
				owner,
				destinationFn(outcome.destination, ref),
				"item-space",
				ref,
				operationId,
				annotations,
			);
			if (
				isMatching(
					{
						type: "inventory",
					},
					outcome.destination,
				)
			)
				inventorySpaceFn(outcome.destination.spaceUid, ref, operationId, annotations);
		}
		if (
			isMatching(
				{
					type: "item",
					subject: "item",
					target: P.nonNullable,
				},
				outcome,
			)
		) {
			dropTargetFn(owner, operationId, outcome.target, outcomePath, annotations);
		}
		if (
			isMatching(
				{
					type: "space-reset",
					targetSpaceUid: P.not(undefined),
				},
				outcome,
			)
		)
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

		outcomeConditionFn(
			owner,
			operationId,
			outcome.available,
			outcomePath,
			"outcome-condition",
			{
				...rollAnnotations,
				outcomeIndex,
			},
		);
	};
	const outcomeFn = (
		owner: string,
		operationId: string,
		table: OutcomeTableSchema.Type | undefined,
		path: Source,
		itemKind: GraphEdge["kind"],
		selfSubjects: readonly string[] = [
			owner,
		],
	) => {
		const sets = readOutcomeSetsFn(table);
		for (const [setIndex, set] of sets.entries()) {
			const setPath = [
				...path,
				...readOutcomeSetSourceFn(table, setIndex),
			];
			const setAnnotations = match(table?.type)
				.with("sequence", () => ({
					outcomeForm: table?.type,
				}))
				.otherwise(() => ({
					outcomeForm: table?.type,
					setId: JSON.stringify([
						operationId,
						"set",
						setIndex,
					]),
					setIndex,
					setWeight: match(set)
						.with(
							{
								weight: P.number,
							},
							({ weight }) => weight,
						)
						.otherwise(() => 1),
					alternative: sets.length > 1,
				}));
			outcomeConditionFn(
				owner,
				operationId,
				match(set)
					.with(
						{
							available: P.string,
						},
						({ available }) => available,
					)
					.otherwise(() => undefined),
				setPath,
				"outcome-set-condition",
				setAnnotations,
			);
			for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries()) {
				const rollPath = [
					...setPath,
					...readOutcomeRollSourceFn(set, rollIndex),
				];
				const rollAnnotations = match(set.type)
					.with("sequence", () => setAnnotations)
					.otherwise(() => ({
						...setAnnotations,
						rollId: JSON.stringify([
							operationId,
							"set",
							setIndex,
							"roll",
							rollIndex,
						]),
						rollIndex,
						chance: roll.chance,
					}));
				for (const [outcomeIndex, outcome] of roll.outcome.entries())
					compileOutcomeLeafFn({
						owner,
						operationId,
						outcome,
						outcomePath: [
							...rollPath,
							"outcome",
							outcomeIndex,
						],
						itemKind,
						selfSubjects,
						rollAnnotations,
						outcomeIndex,
					});
			}
		}
	};
	/** Emits one authored use; collection order and candidate-pool selection are separate concerns. */
	const compileLineUseFactsFn = ({
		authored,
		line,
		execution,
		source,
		owner,
		base,
	}: {
		authored: DefinitionOwner;
		line: LineSchema.Type;
		execution: GraphLineUse | undefined;
		source: Source;
		owner: string;
		base: Source;
	}) => {
		const definition = authored.definition;
		const ownerKind = authored.kind;
		const authoredItem = match(authored)
			.with(
				{
					kind: "item",
				},
				({ definition }) => definition,
			)
			.otherwise(() => undefined);
		const id = JSON.stringify(
			match({
				ownerKind,
				execution,
			})
				.with(
					{
						ownerKind: "space",
						execution: P.nonNullable,
					},
					({ execution }) => [
						"line-execution",
						"space",
						definition.uid,
						execution.uid,
					],
				)
				.with(
					{
						ownerKind: "space",
						execution: undefined,
					},
					() => [
						"line",
						"space",
						definition.uid,
						line.uid,
					],
				)
				.with(
					{
						execution: {
							type: P.union("reaction", "interaction"),
						},
					},
					({ execution }) => [
						"line-execution",
						definition.uid,
						execution.uid,
					],
				)
				.with(
					{
						execution: undefined,
					},
					() => [
						"line",
						line.uid,
					],
				)
				.otherwise(({ execution }) => [
					"line-execution",
					execution?.uid ?? line.uid,
				]),
		);
		const executionSource = match(execution)
			.returnType<Source | undefined>()
			.with(undefined, () => undefined)
			.with(
				{
					type: "interaction",
				},
				({ sourceUid, interactionBranch, lineUid }) => {
					const index = (authoredItem?.interactions ?? []).findIndex(
						({ uid }) => uid === sourceUid,
					);
					const branch = interactionBranch === "dragged" ? "dragged" : "receiver";
					return [
						...base,
						"interactions",
						index,
						branch,
						(authoredItem?.interactions?.[index]?.[branch] ?? []).findIndex(
							(ref) => ref.lineUid === lineUid,
						),
					];
				},
			)
			.with(
				{
					type: "production",
				},
				(execution) => [
					...base,
					"production",
					"lines",
					(authoredItem?.production?.lines ?? []).findIndex(
						({ uid }) => uid === execution.sourceUid,
					),
				],
			)
			.with(
				{
					type: "reaction",
				},
				({ sourceUid, lineUid }) => {
					const index = (definition.reactions ?? []).findIndex(
						({ uid }) => uid === sourceUid,
					);
					return [
						...base,
						"reactions",
						index,
						"lines",
						definition.reactions?.[index]?.lines.findIndex(
							(reference) => reference.lineUid === lineUid,
						) ?? -1,
					];
				},
			)
			.otherwise((execution) => [
				...base,
				execution.type,
				"lines",
				(definition[execution.type]?.lines ?? []).findIndex(
					({ lineUid }) => lineUid === line.uid,
				),
			]);

		const interaction = match(execution)
			.with(
				{
					type: "interaction",
				},
				({ sourceUid }) => authoredItem?.interactions?.find(({ uid }) => uid === sourceUid),
			)
			.otherwise(() => undefined);
		const selfSubjects =
			authoredItem === undefined
				? []
				: readItemLineSubjectsFn({
						item: authoredItem,
						lineUid: line.uid,
						items: [
							...config.itemById.values(),
						],
						executionUid: execution?.uid,
					}).map(({ uid }) => `item:${uid}`);
		operationFn({
			id,
			owner,
			kind: "line",
			source,
			data: line,
			execution,
			executionSource,
			interactionAvailableConditionUid: interaction?.available,
			selfItemUids: selfSubjects.map((subject) => subject.slice("item:".length)),
		});

		if (interaction !== undefined) {
			if (interaction.available !== undefined) {
				const conditionSource = [
					...base,
					"interactions",
					authoredItem?.interactions?.findIndex(({ uid }) => uid === interaction.uid) ??
						-1,
					"available",
				];
				edgeFn(
					owner,
					logicNodeFn(
						"condition",
						definition.uid,
						interaction.available,
						conditionSource,
					),
					"interaction-condition",
					conditionSource,
					id,
				);
			}
			const selectorPath = selectorSourceFn(interaction.selector, [
				...base,
				"interactions",
				authoredItem?.interactions?.findIndex(({ uid }) => uid === interaction.uid) ?? -1,
				"selector",
			]);
			for (const selected of selectorNodesFn(interaction.selector, selectorPath))
				edgeFn(
					interaction.on === "apply" ? owner : selected,
					interaction.on === "apply" ? selected : owner,
					"interaction-selector",
					selectorPath,
					id,
					{
						role: interaction.on === "apply" ? "target" : "source",
						selector: interaction.selector,
						boardLocal: true,
					},
				);
		}

		if (
			isMatching(
				{
					type: "reaction",
				},
				execution,
			) &&
			executionSource !== undefined
		) {
			const triggerSource = [
				...executionSource.slice(0, -2),
				"conditionUid",
			];
			edgeFn(
				owner,
				logicNodeFn(
					"condition",
					definition.uid,
					execution.conditionUid,
					triggerSource,
					ownerKind,
				),
				"reaction-condition",
				triggerSource,
				id,
			);
		}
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
			if (
				isMatching(
					{
						type: "counter",
					},
					input,
				)
			) {
				const counterOwnerItemUids = match(input.target)
					.with(
						{
							type: "self",
						},
						() => selfSubjects.map((subject) => subject.slice("item:".length)),
					)
					.with(
						{
							type: "query",
						},
						({ query }) => [
							query.selector.itemUid,
						],
					)
					.exhaustive();
				const counterSource = [
					...inputPath,
					"counterUid",
				];
				for (const counterOwnerItemUid of counterOwnerItemUids)
					edgeFn(
						logicNodeFn(
							"counter",
							counterOwnerItemUid,
							input.counterUid,
							counterSource,
						),
						owner,
						"counter-input",
						counterSource,
						id,
						annotations,
					);
				continue;
			}
			const selectorRef = selectorSourceFn(input.query.selector, [
				...inputPath,
				"query",
				"selector",
			]);
			for (const selected of selectorNodesFn(input.query.selector, selectorRef))
				edgeFn(selected, owner, "line-material", selectorRef, id, {
					...annotations,
					selector: input.query.selector,
				});
		}
		if (execution?.available !== undefined) {
			const conditionField = "available";
			const conditionSource = [
				...(executionSource ?? source),
				conditionField,
			];
			edgeFn(
				owner,
				logicNodeFn(
					"condition",
					definition.uid,
					execution.available,
					conditionSource,
					ownerKind,
				),
				"line-condition",
				conditionSource,
				id,
				{
					conditionField,
				},
			);
		}
		if (
			isMatching(
				{
					type: "production",
				},
				execution,
			) &&
			executionSource !== undefined
		)
			if (execution.visible !== undefined) {
				const conditionField = "visible";
				const conditionSource = [
					...executionSource,
					conditionField,
				];
				edgeFn(
					owner,
					logicNodeFn(
						"condition",
						definition.uid,
						execution[conditionField],
						conditionSource,
					),
					"line-condition",
					conditionSource,
					id,
					{
						conditionField,
					},
				);
			}

		for (const [influenceIndex, influence] of (execution?.influences ?? []).entries()) {
			if (execution === undefined) continue;
			const influenceSource = [
				...(executionSource ?? source),
				"influences",
				influenceIndex,
			];
			edgeFn(
				owner,
				influenceNodeFn(
					definition.uid,
					{
						type: "production",
						uid: execution.sourceUid,
					},
					influence,
					influenceSource,
				),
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
			selfSubjects,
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
					authored: {
						kind: "item",
						definition: item,
					},
					line,
					execution,
					source,
					owner,
					base,
				});
		}
		for (const [index, production] of (item.production?.lines ?? []).entries()) {
			const execution = executions.find(
				(use) => use.type === "production" && use.sourceUid === production.uid,
			);
			compileLineUseFactsFn({
				authored: {
					kind: "item",
					definition: item,
				},
				line: production.line,
				execution,
				source: [
					...base,
					"production",
					"lines",
					index,
					"line",
				],
				owner,
				base,
			});
		}
	};

	const compileItemInteractionFactsFn = (item: ItemSchema.Type, owner: string, base: Source) => {
		for (const [interactionIndex, interaction] of (item.interactions ?? []).entries()) {
			const source = [
				...base,
				"interactions",
				interactionIndex,
			];
			const id = JSON.stringify([
				owner,
				"interaction",
				interaction.uid,
			]);
			operationFn({
				id,
				owner,
				kind: "interaction",
				source,
				data: interaction,
			});
			if (interaction.available !== undefined) {
				const conditionSource = [
					...source,
					"available",
				];
				edgeFn(
					owner,
					logicNodeFn("condition", item.uid, interaction.available, conditionSource),
					"interaction-condition",
					conditionSource,
					id,
				);
			}
			const selectorPath = selectorSourceFn(interaction.selector, [
				...source,
				"selector",
			]);
			for (const selected of selectorNodesFn(interaction.selector, selectorPath))
				edgeFn(
					interaction.on === "apply" ? owner : selected,
					interaction.on === "apply" ? selected : owner,
					"interaction-selector",
					selectorPath,
					id,
					{
						role: interaction.on === "apply" ? "target" : "source",
						boardLocal: true,
						selector: interaction.selector,
					},
				);
		}
	};
	const compileScheduleFactsFn = (
		item: Pick<ItemSchema.Type, "interval" | "lifetime">,
		owner: string,
		base: Source,
	) => {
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
	const compileOwnerLogicFactsFn = (authored: DefinitionOwner, base: Source) => {
		const definition = authored.definition;
		const ownerKind = authored.kind;
		const authoredItem = match(authored)
			.with(
				{
					kind: "item",
				},
				({ definition }) => definition,
			)
			.otherwise(() => undefined);
		for (const [index, counter] of (authoredItem?.counters ?? []).entries()) {
			const source = [
				...base,
				"counters",
				index,
			];
			const counterNode = logicNodeFn("counter", definition.uid, counter.uid, source);
			edgeFn(`item:${definition.uid}`, counterNode, "item-counter", source);
			for (const [influenceIndex, influence] of (counter.influences ?? []).entries()) {
				const referenceSource = [
					...source,
					"influences",
					influenceIndex,
				];
				edgeFn(
					counterNode,
					influenceNodeFn(
						definition.uid,
						{
							type: "counter",
							uid: counter.uid,
						},
						influence,
						referenceSource,
					),
					"counter-influence",
					referenceSource,
					undefined,
					{
						influenceIndex,
					},
				);
			}
		}
		for (const [conditionIndex, condition] of definition.conditions.entries())
			for (const [index, ruleSet] of condition.ruleSets.entries()) {
				const owner = logicNodeFn(
					"ruleset",
					definition.uid,
					ruleSet.uid,
					[
						...base,
						"conditions",
						conditionIndex,
						"ruleSets",
						index,
					],
					ownerKind,
				);
				for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
					match(rule)
						.with(
							{
								type: "in-space",
							},
							({ spaceUid, not }) => {
								const source = [
									...base,
									"conditions",
									conditionIndex,
									"ruleSets",
									index,
									"rules",
									ruleIndex,
									"spaceUid",
								];
								edgeFn(
									owner,
									nodeFn("space", spaceUid, source),
									"rule-space",
									source,
									undefined,
									{
										not,
										ruleIndex,
									},
								);
							},
						)
						.with(
							{
								type: "time-fact",
							},
							({ atmosphereUid, fact, not }) => {
								const source = [
									...base,
									"conditions",
									conditionIndex,
									"ruleSets",
									index,
									"rules",
									ruleIndex,
									"atmosphereUid",
								];
								edgeFn(
									owner,
									nodeFn("atmosphere", atmosphereUid, source),
									"rule-atmosphere",
									source,
									undefined,
									{
										not,
										ruleIndex,
										timeFact: fact,
									},
								);
							},
						)
						.otherwise(() => undefined);
					if (
						isMatching(
							{
								type: "counter",
							},
							rule,
						)
					) {
						const source = [
							...base,
							"conditions",
							conditionIndex,
							"ruleSets",
							index,
							"rules",
							ruleIndex,
						];
						const counterOwnerUids = match(rule.target)
							.with(
								{
									type: "self",
								},
								() =>
									authoredItem === undefined
										? []
										: readItemRuleSetSubjectsFn({
												item: authoredItem,
												items: [
													...config.itemById.values(),
												],
												ruleSetUid: ruleSet.uid,
											}).map(({ uid }) => uid),
							)
							.with(
								{
									type: "query",
								},
								({ query }) => [
									query.selector.itemUid,
								],
							)
							.exhaustive();
						const counterSource = [
							...source,
							"counterUid",
						];
						for (const counterOwnerUid of counterOwnerUids) {
							edgeFn(
								owner,
								logicNodeFn(
									"counter",
									counterOwnerUid,
									rule.counterUid,
									counterSource,
								),
								"rule-counter",
								counterSource,
								undefined,
								{
									not: rule.not,
									ruleIndex,
									counterRule: rule,
								},
							);
							if (
								isMatching(
									{
										type: "query",
									},
									rule.target,
								)
							) {
								const querySource = [
									...source,
									"target",
									"query",
									"selector",
									"itemUid",
								];
								edgeFn(
									owner,
									nodeFn("item", counterOwnerUid, querySource),
									"rule-reference",
									querySource,
									undefined,
									{
										not: rule.not,
										ruleIndex,
										counterRule: rule,
										boardLocal: true,
									},
								);
							}
						}
						continue;
					}
					match(rule)
						.with(
							{
								type: "pattern",
							},
							(rule) => {
								for (const [cellIndex, cell] of rule.cells.entries())
									match(cell.expect)
										.with("empty", "occupied", () => undefined)
										.otherwise((selector) => {
											const source = selectorSourceFn(selector, [
												...base,
												"conditions",
												conditionIndex,
												"ruleSets",
												index,
												"rules",
												ruleIndex,
												"cells",
												cellIndex,
												"expect",
											]);
											for (const selected of selectorNodesFn(
												selector,
												source,
											))
												edgeFn(
													owner,
													selected,
													"rule-reference",
													source,
													undefined,
													{
														patternCell: cell,
														selector,
														not: rule.not,
														ruleIndex,
														boardLocal: true,
													},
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
					const source = selectorSourceFn(rule.query.selector, [
						...base,
						"conditions",
						conditionIndex,
						"ruleSets",
						index,
						"rules",
						ruleIndex,
						"query",
						"selector",
					]);
					for (const selected of selectorNodesFn(rule.query.selector, source))
						edgeFn(owner, selected, "rule-reference", source, undefined, {
							condition: rule,
							selector: rule.query.selector,
							not: rule.not,
							boardLocal: rule.query.distance !== "spaces",
						});
				}
			}
		for (const [index, condition] of definition.conditions.entries()) {
			const owner = logicNodeFn(
				"condition",
				definition.uid,
				condition.uid,
				[
					...base,
					"conditions",
					index,
				],
				ownerKind,
			);
			for (const [groupIndex, group] of condition.ruleSets.entries()) {
				const source = [
					...base,
					"conditions",
					index,
					"ruleSets",
					groupIndex,
				];
				edgeFn(
					owner,
					logicNodeFn("ruleset", definition.uid, group.uid, source, ownerKind),
					"condition-ruleset",
					source,
					undefined,
					{
						not: group.not,
					},
				);
			}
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
	for (const usage of readMaterialUsagesFn(config)) {
		if (usage.kind !== "atmosphere") continue;
		edgeFn(
			nodeFn("atmosphere", usage.ownerUid, usage.path),
			nodeFn("material", usage.materialUid, usage.path),
			"background-material",
			usage.path,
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
		compileOwnerLogicFactsFn(
			{
				kind: "item",
				definition: item,
			},
			base,
		);
		compileItemLineFactsFn(item, owner, base);
		compileItemInteractionFactsFn(item, owner, base);
		compileScheduleFactsFn(item, owner, base);
		for (const [index, alternative] of (item.artwork.alternatives ?? []).entries()) {
			const source = [
				...base,
				"artwork",
				"alternatives",
				index,
				"conditionUid",
			];
			const materialSource = [
				...base,
				"artwork",
				"alternatives",
				index,
				"materialUid",
			];
			edgeFn(
				owner,
				nodeFn("material", alternative.materialUid, materialSource),
				"item-material",
				materialSource,
			);
			edgeFn(
				owner,
				logicNodeFn("condition", item.uid, alternative.conditionUid, source),
				"artwork-condition",
				source,
			);
		}
	}
	for (const [index, space] of (config.spaces ?? []).entries()) {
		const owner = `space:${space.uid}`;
		const base: Source = [
			"spaces",
			index,
		];
		compileOwnerLogicFactsFn(
			{
				kind: "space",
				definition: space,
			},
			base,
		);
		compileScheduleFactsFn(space, owner, base);
		const executions = readSpaceLineUsesFn(space);
		for (const [lineIndex, line] of space.lines.entries()) {
			const uses = executions.filter((use) => use.lineUid === line.uid);
			for (const execution of uses.length === 0
				? [
						undefined,
					]
				: uses)
				compileLineUseFactsFn({
					authored: {
						kind: "space",
						definition: space,
					},
					line,
					execution,
					source: [
						...base,
						"lines",
						lineIndex,
					],
					owner,
					base,
				});
		}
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
