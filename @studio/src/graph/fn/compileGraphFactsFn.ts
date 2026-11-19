import type { z } from "zod";
import type { DropDestinationSchema } from "~/outcome/schema/DropDestinationSchema";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { readInteractionSubjectsFn } from "~/item-definition/fn/readInteractionSubjectsFn";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { DropTargetSchema } from "~/outcome/schema/DropTargetSchema";
import { readMaterialUsagesFn } from "~/artwork-material/fn/readMaterialUsagesFn";
import { readGraphSpaceDestinationIdFn } from "~studio/graph/fn/readGraphSpaceDestinationIdFn";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { isMatching, match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphFacts } from "~studio/graph/type/GraphFacts";
import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";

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
		...args:
			| [
					kind: Exclude<
						GraphNode["kind"],
						"ruleset" | "condition" | "destination" | "start"
					>,
					key: number,
					source: Source,
			  ]
			| [
					kind: "destination" | "start",
					key: string,
					source: Source,
			  ]
	): string => {
		const [kind, key, source] = args;
		const id = kind === "start" ? "start" : `${kind}:${key}`;
		if (nodes.has(id)) return id;
		const base = {
			id,
			kind,
			source,
		};
		const node = match(args)
			.returnType<GraphNode>()
			.with(
				[
					"counter",
					P.number,
					P._,
				],
				([, key]) => {
					const index = config.counters.findIndex(({ uid }) => uid === key);
					const counter = config.counters[index];
					return {
						...base,
						title: counter?.title ?? String(key),
						missing: counter === undefined,
						source:
							counter === undefined
								? source
								: [
										"counters",
										index,
									],
					};
				},
			)
			.with(
				[
					"playlist",
					P.number,
					P._,
				],
				([, key]) => {
					const playlists = config.music?.playlists;
					const playlist =
						playlists !== undefined && Object.hasOwn(playlists, key)
							? playlists[key]
							: undefined;
					return {
						...base,
						title: playlist?.title ?? "Playlist not found.",
						missing: playlist === undefined,
						source: [
							"music",
							"playlists",
							key,
						],
					};
				},
			)
			.with(
				[
					"item",
					P.number,
					P._,
				],
				([, key]) => {
					const item = config.itemById.get(key);
					return {
						...base,
						title: item?.title ?? String(key),
						missing: item === undefined,
						source:
							item === undefined
								? source
								: [
										"items",
										key,
									],
					};
				},
			)
			.with(
				[
					"space",
					P.number,
					P._,
				],
				([, key]) => {
					const space = spaces.get(key);
					return {
						...base,
						title: space?.title ?? String(key),
						missing: space === undefined,
					};
				},
			)
			.with(
				[
					"material",
					P.number,
					P._,
				],
				([, key]) => {
					const index = config.materials.findIndex((entry) => entry.uid === key);
					const material = config.materials[index];
					return {
						...base,
						title: material?.title ?? String(key),
						missing: material === undefined,
						source:
							material === undefined
								? source
								: [
										"materials",
										index,
									],
					};
				},
			)
			.with(
				[
					"atmosphere",
					P.number,
					P._,
				],
				([, key]) => {
					const atmosphere = atmospheres.get(key);
					return {
						...base,
						title: atmosphere?.entry.title ?? String(key),
						missing: atmosphere === undefined,
						source:
							atmosphere === undefined
								? source
								: [
										"atmospheres",
										atmosphere.index,
									],
					};
				},
			)
			.with(
				[
					"destination",
					P.string,
					P._,
				],
				([, key]) => {
					const parsed = IdKeySchema.safeParse(
						key.startsWith("inventory:") ? key.slice(10) : undefined,
					);
					const inventorySpaceUid = parsed.success ? parsed.data : undefined;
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
									inventorySpaceUid: P.number,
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
							.with(
								{
									key: "parent",
								},
								() => "Parent Board",
							)
							.otherwise(({ key }) => `Space ${key}`),
						missing: inventorySpaceUid !== undefined && inventorySpace === undefined,
						...(inventorySpaceUid === undefined
							? {}
							: {
									spaceUid: inventorySpaceUid,
								}),
					};
				},
			)
			.with(
				[
					"start",
					P.string,
					P._,
				],
				([, key]) => ({
					...base,
					title: key,
					missing: false,
				}),
			)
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
					"groupUid",
				],
			)
			.exhaustive();
	const logicNodeFn = (
		kind: "condition",
		ownerUid: number,
		uid: number,
		source: Source,
	): string => {
		const identity = {
			ownerItemUid: ownerUid,
		};
		const id = readGraphLogicIdFn({
			kind,
			...identity,
			uid,
		});
		if (nodes.has(id)) return id;
		const field = "conditions";
		const item = config.itemById.get(ownerUid);
		const entries = item?.conditions;
		const index = entries?.findIndex((entry) => entry.uid === uid) ?? -1;
		const entry = entries?.[index];
		nodes.set(id, {
			id,
			kind,
			...identity,
			localUid: uid,
			title: entry?.title ?? String(uid),
			missing: entry === undefined,
			source:
				entry === undefined
					? source
					: [
							"items",
							ownerUid,
							field,
							index,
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
		// Tuples preserve operation, source path and each concrete selector occurrence independently.
		const operation = operationId === undefined ? undefined : operationById.get(operationId);
		const localSource =
			operation === undefined ? source : source.slice(operation.source.length);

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
						kind: "interaction-branch",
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

	const destinationNodeFn = (
		destination: z.infer<typeof SpaceDestinationSchema> | z.infer<typeof DropDestinationSchema>,
	) =>
		match(destination)
			.with(
				{
					type: "space",
				},
				({ spaceUid }) => ({
					kind: "space" as const,
					key: spaceUid,
				}),
			)
			.otherwise((destination) => ({
				kind: "destination" as const,
				key: readGraphSpaceDestinationIdFn(destination).slice("destination:".length),
			}));
	const destinationFn = (
		destination: z.infer<typeof SpaceDestinationSchema> | z.infer<typeof DropDestinationSchema>,
		source: Source,
	): string =>
		match(destinationNodeFn(destination))
			.with(
				{
					kind: "space",
				},
				({ key }) => nodeFn("space", key, source),
			)
			.with(
				{
					kind: "destination",
				},
				({ key }) => nodeFn("destination", key, source),
			)
			.exhaustive();

	const inventorySpaceFn = (
		spaceUid: number,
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
		conditionUid: number | undefined,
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
			logicNodeFn("condition", Number(owner.slice("item:".length)), conditionUid, source),
			kind,
			source,
			operationId,
			{
				...annotations,
				outcomeConditionField: "available",
			},
		);
	};
	/** An addressed spawn references its global Space independently of the spawned Item. */
	const dropTargetFn = (
		owner: string,
		operationId: string,
		target: z.infer<typeof DropTargetSchema>,
		outcomePath: Source,
		annotations: GraphEdge["annotations"],
	) => {
		const source = [
			...outcomePath,
			"target",
			"spaceUid",
		];
		edgeFn(
			owner,
			nodeFn("space", target.spaceUid, source),
			"item-space",
			source,
			operationId,
			annotations,
		);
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
						type: P.union("counter", "counter-transfer"),
					},
					() => true,
				)
				.with(
					{
						type: "item",
					},
					({ destination, target }) => destination === undefined && target === undefined,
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
					type: "item",
					subject: "self",
				},
				() => ({
					kind: "item" as const,
					key: Number(owner.slice("item:".length)),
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
							() => Number(owner.slice("item:".length)),
						)
						.with(
							{
								type: "query",
								itemUid: P.select(),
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
					type: P.union("counter", "counter-transfer"),
				},
				({ counterUid }) => ({
					kind: "counter" as const,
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
					key: Number(owner.slice("item:".length)),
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
					key: playlistUid,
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
					key: Number(owner.slice("item:".length)),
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
							spaceUid: P.number,
						},
					},
					() => [
						"spaceUid",
					],
				)
				.otherwise(() => []),
		];
		const mutatesSelf = match(outcome)
			.with(
				{
					type: P.union("move", "remove"),
				},
				() => true,
			)
			.with(
				{
					type: "item",
					subject: "self",
				},
				() => true,
			)
			.with(
				{
					type: "order",
					target: {
						type: "self",
					},
				},
				() => true,
			)
			.otherwise(() => false);
		const edgeTargets = mutatesSelf
			? selfSubjects.map((subject) => ({
					...target,
					kind: "item" as const,
					key: Number(subject.slice("item:".length)),
				}))
			: [
					target,
				];
		for (const edgeTarget of edgeTargets) {
			const targetId = match(edgeTarget)
				.with(
					{
						kind: "destination",
					},
					({ key }) => nodeFn("destination", key, source),
				)
				.otherwise(({ kind, key }) => nodeFn(kind, key, source));
			edgeFn(owner, targetId, edgeTarget.edgeKind, source, operationId, annotations);
		}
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
							spaceUid: P.number,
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
		// biome-ignore lint/plugin/review-if-heavy-block: Outcome edges are additive. An Item Outcome may emit both a destination edge and a target edge in this order.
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
		table: OutcomePlanSchema.Type | undefined,
		path: Source,
		itemKind: GraphEdge["kind"],
		selfSubjects: readonly string[] = [
			owner,
		],
	) => {
		if (
			isMatching(
				{
					type: "roll-set",
					available: P.number,
				},
				table,
			)
		)
			outcomeConditionFn(owner, operationId, table.available, path, "outcome-set-condition", {
				outcomeForm: table.type,
			});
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
							available: P.number,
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
	const interactionReferencesFn = (
		owner: string,
		operationId: string,
		interaction: Pick<InteractionSchema.Type, "on" | "selector">,
		source: Source,
	) => {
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
				operationId,
				{
					role: interaction.on === "apply" ? "target" : "source",
					selector: interaction.selector,
					boardLocal: true,
				},
			);
	};
	const compileItemProductionFactsFn = (item: ItemSchema.Type, owner: string) => {
		for (const { line, path } of readItemLineEntriesFn({
			item,
			itemUid: item.uid,
		})) {
			const source: Source = [
				"items",
				item.uid,
				...path.slice(2),
			];
			const id = JSON.stringify([
				"production",
				line.uid,
			]);
			const selfSubjects = [
				`item:${item.uid}`,
			];
			operationFn({
				id,
				owner,
				kind: "line",
				source,
				data: line,
				selfItemUids: [
					item.uid,
				],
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
			for (const conditionField of [
				"available",
				"runWhile",
				"visible",
			] as const) {
				const conditionUid = line[conditionField];
				if (conditionUid === undefined) continue;
				const conditionSource = [
					...source,
					conditionField,
				];
				edgeFn(
					owner,
					logicNodeFn("condition", item.uid, conditionUid, conditionSource),
					"line-condition",
					conditionSource,
					id,
					{
						conditionField,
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
			interactionReferencesFn(owner, id, interaction, source);
			for (const branch of [
				"dragged",
				"receiver",
			] as const) {
				const action = interaction[branch];
				if (action === undefined) continue;
				const branchId = JSON.stringify([
					owner,
					"interaction",
					interaction.uid,
					branch,
				]);
				const branchSource = [
					...source,
					branch,
				];
				const selfItemUids = readInteractionSubjectsFn({
					item,
					items,
					interaction,
					branch,
				}).map(({ uid }) => uid);
				operationFn({
					id: branchId,
					owner,
					kind: "interaction-branch",
					source: branchSource,
					data: action,
					interaction: {
						uid: interaction.uid,
						on: interaction.on,
						selector: interaction.selector,
					},
					branch,
					selfItemUids,
				});
				interactionReferencesFn(owner, branchId, interaction, source);
				outcomeFn(
					owner,
					branchId,
					action,
					branchSource,
					"interaction-item-outcome",
					selfItemUids.map((uid) => `item:${uid}`),
				);
			}
		}
	};
	const compileScheduleFactsFn = (
		definition: Pick<ItemSchema.Type, "interval">,
		owner: string,
		base: Source,
	) => {
		for (const [index, timer] of (definition.interval ?? []).entries()) {
			const source = [
				...base,
				"interval",
				index,
			];
			const id = JSON.stringify([
				owner,
				"interval",
				timer.uid,
			]);
			operationFn({
				id,
				owner,
				source,
				kind: "interval",
				data: timer,
			});
			outcomeFn(
				owner,
				id,
				timer,
				source,
				"interval-item-outcome",
				owner.startsWith("item:")
					? [
							owner,
						]
					: [],
			);
		}
	};
	const compileCounterFactsFn = (item: ItemSchema.Type, base: Source) => {
		for (const [index, counter] of (item.counters ?? []).entries()) {
			const source = [
				...base,
				"counters",
				index,
			];
			const counterNode = nodeFn("counter", counter.uid, source);
			edgeFn(`item:${item.uid}`, counterNode, "item-counter", source);
		}
	};
	const compileItemLogicFactsFn = (definition: ItemSchema.Type, base: Source) => {
		const ownerIdentity = {
			ownerItemUid: definition.uid,
		};
		for (const [conditionIndex, condition] of definition.conditions.entries()) {
			const conditionPath = [
				...base,
				"conditions",
				conditionIndex,
			];
			const conditionNode = logicNodeFn(
				"condition",
				definition.uid,
				condition.uid,
				conditionPath,
			);
			for (const {
				node: rule,
				path: nodePath,
				parent,
				index: ruleIndex,
			} of readConditionNodesFn(condition.root)) {
				const rulePath = [
					...conditionPath,
					...nodePath,
				];
				if (rule.type === "group") {
					const groupId = readGraphLogicIdFn({
						kind: "ruleset",
						...ownerIdentity,
						uid: rule.uid,
					});
					nodes.set(groupId, {
						id: groupId,
						kind: "ruleset",
						...ownerIdentity,
						localUid: rule.uid,
						title: rule.title || rule.operator.toUpperCase(),
						missing: false,
						source: rulePath,
					});
					edgeFn(conditionNode, groupId, "condition-ruleset", rulePath, undefined, {
						not: rule.not ?? false,
					});
					continue;
				}
				const owner =
					parent === undefined
						? conditionNode
						: readGraphLogicIdFn({
								kind: "ruleset",
								...ownerIdentity,
								uid: parent.uid,
							});
				match(rule)
					.with(
						{
							type: "in-space",
						},
						({ spaceUid, not }) => {
							const source = [
								...rulePath,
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
							type: "atmosphere-phase",
						},
						({ atmosphereUid, phaseUid, space, not }) => {
							const source = [
								...rulePath,
								phaseUid === undefined ? "atmosphereUid" : "phaseUid",
							];
							edgeFn(
								owner,
								nodeFn("atmosphere", atmosphereUid, [
									...rulePath,
									"atmosphereUid",
								]),
								"rule-atmosphere-phase",
								source,
								undefined,
								{
									not,
									ruleIndex,
									phaseUid,
								},
							);
							if (space.type === "space") {
								const source = [
									...rulePath,
									"space",
									"spaceUid",
								];
								edgeFn(
									owner,
									nodeFn("space", space.spaceUid, source),
									"rule-space",
									source,
									undefined,
									{
										not,
										ruleIndex,
									},
								);
							}
						},
					)
					.otherwise(() => undefined);
				if (
					isMatching(
						{
							type: P.union("counter", "has-counter"),
						},
						rule,
					)
				) {
					const counterSource = [
						...rulePath,
						"counterUid",
					];
					edgeFn(
						owner,
						nodeFn("counter", rule.counterUid, counterSource),
						"rule-counter",
						counterSource,
						undefined,
						{
							not: rule.not,
							ruleIndex,
							...match(rule)
								.with(
									{
										type: "counter",
									},
									(counterRule) => ({
										counterRule,
									}),
								)
								.with(
									{
										type: "has-counter",
									},
									() => ({
										counterPresence: true,
									}),
								)
								.exhaustive(),
						},
					);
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
									.with("empty", () => undefined)
									.otherwise((selector) => {
										const source = selectorSourceFn(selector, [
											...rulePath,
											"cells",
											cellIndex,
											"expect",
										]);
										for (const selected of selectorNodesFn(selector, source))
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
					...rulePath,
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
	};
	for (const key of Array.from(config.itemById.keys()).sort((left, right) => left - right))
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
	for (const uid of Object.keys(config.music?.playlists ?? {})
		.map(Number)
		.sort((left, right) => left - right))
		nodeFn("playlist", uid, [
			"music",
			"playlists",
			uid,
		]);
	for (const [index, counter] of config.counters.entries())
		nodeFn("counter", counter.uid, [
			"counters",
			index,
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
		compileCounterFactsFn(item, base);
		compileItemLogicFactsFn(item, base);
		compileItemProductionFactsFn(item, owner);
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
