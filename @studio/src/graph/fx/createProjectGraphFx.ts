import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { encodeGameConfigJsonFn } from "~studio/game-config/fn/encodeGameConfigJsonFn";
import { compileGraphAuditFn } from "~studio/graph/fn/compileGraphAuditFn";
import { queryGraphAuditFx } from "~studio/graph/fx/queryGraphAuditFx";
import type { GraphAuditIndex } from "~studio/graph/type/GraphAuditIndex";
import { isMatching, match, P } from "ts-pattern";
import { Clock, Effect, Random } from "effect";
import type { z } from "zod";
import { formatZodIssuesFn } from "~studio/graph/fn/formatZodIssuesFn";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { readItemSearchTermsFn } from "~studio/item-definition/fn/readItemSearchTermsFn";
import { readGraphOperationSummaryFn } from "~studio/graph/fn/readGraphOperationSummaryFn";
import { readGraphOperationOutcomeFn } from "~studio/graph/fn/readGraphOperationOutcomeFn";
import type { GraphDiscoveryOperation } from "~studio/graph/type/GraphDiscoveryOperation";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import type { GraphOperationsQuerySchema } from "~studio/graph/schema/GraphOperationsQuerySchema";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { aggregateGraphOperationsFx } from "~studio/graph/fx/aggregateGraphOperationsFx";
import { queryGraphStructureFx } from "~studio/graph/fx/queryGraphStructureFx";
import { queryGraphFlowFx } from "~studio/graph/fx/queryGraphFlowFx";
import type { GraphOperationIndex } from "~studio/graph/type/GraphOperationIndex";
import { GraphDiscoveryQuerySchema } from "~studio/graph/schema/GraphDiscoveryQuerySchema";
import { GraphBatchQuerySchema } from "~studio/graph/schema/GraphBatchQuerySchema";
import { GraphOperationReadSchema } from "~studio/graph/schema/GraphOperationReadSchema";
import { readGraphDiscoveryFn } from "~studio/graph/fn/readGraphDiscoveryFn";
import { readGraphDiscoveryNodeFn } from "~studio/graph/fn/readGraphDiscoveryNodeFn";

import type { GraphDiscoveryResult } from "~studio/graph/type/GraphDiscoveryResult";
import type { GraphBatchResult } from "~studio/graph/type/GraphBatchResult";
import type { GraphOperationReadResult } from "~studio/graph/type/GraphOperationReadResult";
import { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";
import { GraphQueryError } from "~studio/graph/error/GraphQueryError";
import type { GraphFacts } from "~studio/graph/type/GraphFacts";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { ProjectGraphSnapshot } from "~studio/graph/type/ProjectGraphSnapshot";
import type { ProjectGraph } from "~studio/graph/type/ProjectGraph";

interface Snapshot {
	readonly projectId: string;
	readonly revision: number;
	readonly snapshotId: string;
	readonly configKey: string;
	readonly facts: GraphFacts;
	readonly outgoing: ReadonlyMap<
		string,
		readonly (readonly [
			number,
			string,
		])[]
	>;
	readonly incoming: ReadonlyMap<
		string,
		readonly (readonly [
			number,
			string,
		])[]
	>;
	readonly searchNodesFx: (query: string) => Effect.Effect<readonly number[]>;
	readonly operationIndex: GraphOperationIndex;
	readonly auditIndex: GraphAuditIndex;
	readonly operationReferences: readonly string[];
	readonly operationByReference: ReadonlyMap<string, number>;
	readonly operationSummaries: readonly GraphDiscoveryOperation[];
	readonly discoveryIndex: readGraphDiscoveryFn.Index;
	readonly searchOperationsFx: (
		search: NonNullable<GraphOperationsQuerySchema.Type["search"]>,
	) => Effect.Effect<readonly number[]>;
	readonly operationById: ReadonlyMap<string, number>;
	readonly operationKinds: ReadonlyMap<string, ReadonlySet<number>>;
	readonly owners: ReadonlyMap<string, ReadonlySet<number>>;
	readonly participants: ReadonlyMap<string, ReadonlySet<number>>;
	readonly participantRoles: ReadonlyMap<string, ReadonlySet<number>>;
	readonly roles: ReadonlyMap<string, ReadonlySet<number>>;
}

const readAdjacentRowsFn = (
	snapshot: Snapshot,
	nodeId: string,
	direction: GraphQuerySchema.Type["direction"],
) =>
	match(direction)
		.with("out", () => snapshot.outgoing.get(nodeId) ?? [])
		.with("in", () => snapshot.incoming.get(nodeId) ?? [])
		.with("both", () => [
			...(snapshot.outgoing.get(nodeId) ?? []),
			// A self-edge has one occurrence ordinal even though both indexes contain it.
			...(snapshot.incoming.get(nodeId) ?? []).filter(([, next]) => next !== nodeId),
		])
		.exhaustive();

interface Continuation {
	readonly snapshotId: string;
	readonly revision: number;
	readonly filters: string;
	readonly offset: number;
	readonly auditAnalysis?: queryGraphAuditFx.Result;
}
const ContinuationLimit = 1024;
const readOperationFilterFn = (
	operation: GraphDiscoveryOperation,
	authored: GraphOperation,
	filter: GraphOperationsQuerySchema.Type["filter"],
) => {
	if (filter === undefined) return true;
	if (filter.outcomeType !== undefined) {
		const outcomes = readGraphOperationOutcomeFn(authored);
		if (
			!readOutcomeSetsFn(outcomes).some((set) =>
				readOutcomeRollsFn(set).some((roll) =>
					roll.outcome.some((outcome) => outcome.type === filter.outcomeType),
				),
			)
		)
			return false;
	}
	return Object.entries(filter).every(([key, expected]) => {
		if (key === "outcomeType") return true;
		if (expected === undefined) return true;
		if (!Object.hasOwn(operation, key)) return false;
		const actual: unknown = Reflect.get(operation, key);
		if (typeof expected !== "object") return actual === expected;
		return (
			typeof actual === "number" &&
			(expected.gte === undefined || actual >= expected.gte) &&
			(expected.lte === undefined || actual <= expected.lte) &&
			(expected.gt === undefined || actual > expected.gt) &&
			(expected.lt === undefined || actual < expected.lt)
		);
	});
};

/** Reference substitution belongs only to discovery; canonical facts retain their exact identities. */
const readOperationReferencesFn = (
	result: GraphDiscoveryResult,
	snapshot: Snapshot,
): GraphDiscoveryResult => {
	const referenceFn = (id: string) =>
		snapshot.operationReferences[snapshot.operationById.get(id)!];
	return {
		...result,
		operations: result.operations.map((operation) => ({
			...operation,
			id: referenceFn(operation.id),
		})),
		edges: result.edges.map((edge) =>
			edge.operationId === undefined
				? edge
				: {
						...edge,
						operationId: referenceFn(edge.operationId),
					},
		),
		...(result.flows === undefined
			? {}
			: {
					flows: result.flows.map((flow) => ({
						...flow,
						steps: flow.steps.map((step) => ({
							...step,
							operationId: referenceFn(step.operationId),
							evidence:
								step.evidence.scheduling === undefined
									? step.evidence
									: {
											...step.evidence,
											scheduling: {
												...step.evidence.scheduling,
												operationId: referenceFn(
													step.evidence.scheduling.operationId,
												),
											},
										},
						})),
					})),
				}),
		...(result.audit === undefined
			? {}
			: {
					audit: {
						...result.audit,
						matches: result.audit.matches.map((entry) => ({
							...entry,
							facts: entry.facts.map((fact) =>
								fact.kind === "space"
									? fact
									: {
											...fact,
											operationIds: fact.operationIds.map(referenceFn),
										},
							),
						})),
					},
				}),
		...(result.matches === undefined
			? {}
			: {
					matches: result.matches.map((entry) => ({
						...entry,
						operationId: referenceFn(entry.operationId),
					})),
				}),
	};
};

type DiscoveryQuery<K extends GraphDiscoveryQuerySchema.Type["kind"]> = Extract<
	GraphDiscoveryQuerySchema.Type,
	{
		kind: K;
	}
>;
type PagedQuery = Extract<
	GraphDiscoveryQuerySchema.Type,
	{
		kind: "operations" | "connections" | "audit";
	}
>;
const filterKeyFn = (query: PagedQuery): string =>
	JSON.stringify(
		match(query)
			.with(
				{
					kind: "connections",
				},
				(query) => ({
					kind: query.kind,
					from: query.from,
					to: query.to ?? null,
					direction: query.direction,
					kinds:
						query.kinds === undefined
							? null
							: [
									...new Set(query.kinds),
								].sort(),
				}),
			)
			.with(
				{
					kind: "operations",
				},
				(query) => ({
					kind: query.kind,
					operationKinds:
						query.operationKinds === undefined
							? null
							: [
									...new Set(query.operationKinds),
								].sort(),
					owner: query.owner ?? null,
					participant: query.participant ?? null,
					role: query.role ?? null,
					search: query.search ?? null,
					filter: query.filter ?? null,
					aggregate: query.aggregate ?? null,
				}),
			)
			.with(
				{
					kind: "audit",
				},
				(query) => ({
					kind: query.kind,
					audit: query.audit,
					mode: query.mode,
					itemUids:
						query.itemUids === undefined
							? null
							: [
									...new Set(query.itemUids),
								].sort((left, right) => left - right),
				}),
			)
			.exhaustive(),
	);

const readQueryStatusFn = (found: boolean, truncated: boolean): GraphResult["status"] =>
	match({
		found,
		truncated,
	})
		.with(
			{
				found: true,
			},
			() => "yes" as const,
		)
		.with(
			{
				truncated: true,
			},
			() => "unknown" as const,
		)
		.otherwise(() => "no" as const);

/**
 * Owns snapshot-local adjacency indexes, revision isolation and bounded query capabilities.
 *
 * - `publishFx` compares project identity, revision and serialized canonical config; identical
 *   content reuses the indexed snapshot, while a same-marker replacement creates a new one.
 *   Full-config work happens only here, never inside the bound query capabilities.
 * - Outgoing/incoming adjacency rows are built once per snapshot from canonical edge occurrences
 *   and keep the edge ordinal and exact neighbor; `both` emits a self-edge once without merging
 *   parallel occurrences. Structural traversal and paged Connections share this lookup.
 * - Captured readers keep their detached snapshot for in-flight work after a newer publication.
 * - Continuation tokens are session-local, FIFO-bounded and bound to snapshot and query shape.
 */
export const createProjectGraphFx = Effect.fn("createProjectGraphFx")(
	function* (): Effect.fn.Return<ProjectGraph> {
		const sessionId = [
			yield* Random.next,
			yield* Random.next,
		]
			.map((value) =>
				Math.floor(value * 0x100000000)
					.toString(36)
					.padStart(7, "0"),
			)
			.join("");
		const continuations = new Map<string, Continuation>();
		const continuationPrefix = `c_${sessionId}_`;
		const continuationTokenFn = (sequence: number) =>
			`${continuationPrefix}${sequence.toString(36)}`;
		let continuationSequence = 0;
		const issueContinuationFx = (continuation: Continuation) =>
			Effect.sync(() => {
				const token = continuationTokenFn(++continuationSequence);
				continuations.set(token, continuation);
				if (continuations.size > ContinuationLimit)
					continuations.delete(continuations.keys().next().value!);
				return token;
			});
		let sequence = 0;
		let snapshot: Snapshot | undefined;
		const captureSnapshotFx = (project: ProjectPayloadSchema.Type) =>
			Effect.sync(() => {
				// Admission, not each query, compares content: Refresh may keep the persisted marker.
				// Never infer unchanged content from caller identity or revision alone.
				const configKey = encodeGameConfigJsonFn(project.config);
				if (
					snapshot?.projectId !== project.projectId ||
					snapshot.revision !== project.revision ||
					snapshot.configKey !== configKey
				) {
					// Snapshot data is detached from caller-owned config and never returned by reference.
					const config = structuredClone(project.config);
					const facts = compileGraphFactsFn(config);
					const outgoing = new Map<
						string,
						[
							number,
							string,
						][]
					>();
					const incoming = new Map<
						string,
						[
							number,
							string,
						][]
					>();
					for (const [index, edge] of facts.edges.entries()) {
						const from = outgoing.get(edge.from) ?? [];
						from.push([
							index,
							edge.to,
						]);
						outgoing.set(edge.from, from);
						const to = incoming.get(edge.to) ?? [];
						to.push([
							index,
							edge.from,
						]);
						incoming.set(edge.to, to);
					}
					const operationById = new Map(
						facts.operations.map((operation, index) => [
							operation.id,
							index,
						]),
					);
					const operationKinds = new Map<string, Set<number>>();
					const owners = new Map<string, Set<number>>();
					const participants = new Map<string, Set<number>>();
					const participantRoles = new Map<string, Set<number>>();
					const roles = new Map<string, Set<number>>();
					const addIndexFn = (
						index: Map<string, Set<number>>,
						key: string,
						value: number,
					) => {
						const values = index.get(key) ?? new Set<number>();
						values.add(value);
						index.set(key, values);
					};
					for (const [index, operation] of facts.operations.entries()) {
						addIndexFn(operationKinds, operation.kind, index);
						addIndexFn(owners, operation.owner, index);
					}
					const operationIndex = compileGraphOperationIndexFn(facts);
					const operationParticipants = operationIndex.participants;
					for (const participant of operationParticipants) {
						const index = operationById.get(participant.operationId)!;
						addIndexFn(participants, participant.nodeId, index);
						addIndexFn(roles, participant.role, index);
						addIndexFn(
							participantRoles,
							JSON.stringify([
								participant.nodeId,
								participant.role,
							]),
							index,
						);
					}
					const snapshotId = `${sessionId}_${(++sequence).toString(36)}`;
					const operationReferences = facts.operations.map(
						(_, index) => `op_${snapshotId}_${index.toString(36)}`,
					);
					const operationByReference = new Map(
						operationReferences.map((reference, index) => [
							reference,
							index,
						]),
					);
					const nodeTitles = new Map(
						facts.nodes.map((node) => [
							node.id,
							node.title,
						]),
					);
					const operationSummaries = facts.operations.map((operation) =>
						readGraphOperationSummaryFn(
							operation,
							nodeTitles.get(operation.owner) ?? operation.owner,
						),
					);
					// Search state belongs to this detached capture, including a reader's late first search.
					let participantTitles: Map<string, Set<string>> | undefined;
					const operationSearchFns = new Map<
						NonNullable<GraphOperationsQuerySchema.Type["search"]>["scope"],
						(query: string) => readonly number[]
					>();
					const searchOperationsFx: Snapshot["searchOperationsFx"] = (search) =>
						Effect.sync(() => {
							let searchFn = operationSearchFns.get(search.scope);
							if (searchFn !== undefined) return searchFn(search.text);
							if (
								(search.scope === "participant" || search.scope === "all") &&
								participantTitles === undefined
							) {
								participantTitles = new Map();
								for (const participant of operationParticipants) {
									const titles =
										participantTitles.get(participant.operationId) ??
										new Set<string>();
									titles.add(
										nodeTitles.get(participant.nodeId) ?? participant.nodeId,
									);
									participantTitles.set(participant.operationId, titles);
								}
							}
							const candidates = match(search.scope)
								.with("title", () =>
									operationSummaries.map((operation, index) => ({
										terms: [
											operation.title,
										],
										value: index,
									})),
								)
								.with("owner", () =>
									operationSummaries.map((operation, index) => ({
										terms: [
											nodeTitles.get(operation.owner) ?? operation.owner,
										],
										value: index,
									})),
								)
								.with("participant", () =>
									operationSummaries.map((operation, index) => ({
										terms: [
											...(participantTitles?.get(operation.id) ?? []),
										],
										value: index,
									})),
								)
								.with("all", () =>
									operationSummaries.map((operation, index) => ({
										terms: [
											operation.title,
											nodeTitles.get(operation.owner) ?? operation.owner,
										],
										relatedTerms: [
											...(participantTitles?.get(operation.id) ?? []),
										],
										value: index,
									})),
								)
								.exhaustive();
							searchFn = createFuzzySearchFn({
								candidates,
							});
							operationSearchFns.set(search.scope, searchFn);
							return searchFn(search.text);
						});
					let nodeSearchFn: ((query: string) => readonly number[]) | undefined;
					const searchNodesFx: Snapshot["searchNodesFx"] = (query) =>
						Effect.sync(() => {
							nodeSearchFn ??= createFuzzySearchFn({
								candidates: facts.nodes.map((node, index) => {
									const identity = node.id.slice(node.id.indexOf(":") + 1);
									const item =
										node.kind === "item" && !node.missing
											? config.itemById.get(Number(identity))
											: undefined;
									if (item === undefined)
										return {
											terms: [
												node.title,
												node.id,
												identity,
											],
											value: index,
										};
									const terms = readItemSearchTermsFn(item);
									return {
										...terms,
										identityTerms: [
											node.id,
											...terms.identityTerms,
										],
										value: index,
									};
								}),
							});
							return nodeSearchFn(query);
						});
					snapshot = {
						snapshotId,
						searchNodesFx,
						operationIndex,
						auditIndex: compileGraphAuditFn(facts, operationIndex),
						operationReferences,
						operationByReference,
						operationSummaries,
						discoveryIndex: {
							nodes: operationIndex.nodes,
							edges: new Map(
								facts.edges.map((edge) => [
									edge.id,
									edge,
								]),
							),
							operations: new Map(
								operationSummaries.map((operation) => [
									operation.id,
									operation,
								]),
							),
						},
						searchOperationsFx,
						operationById,
						operationKinds,
						owners,
						participants,
						participantRoles,
						roles,
						projectId: project.projectId,
						revision: project.revision,
						configKey,
						facts,
						outgoing,
						incoming,
					};
				}
				return snapshot;
			});
		const runQueryFx = (snapshot: Snapshot, query: GraphQuerySchema.Type) =>
			queryGraphStructureFx({
				facts: snapshot.facts,
				nodes: snapshot.operationIndex.nodes,
				projectId: snapshot.projectId,
				revision: snapshot.revision,
				query,
				adjacentFn: (nodeId) => readAdjacentRowsFn(snapshot, nodeId, query.direction),
			});
		const parseInputFx = <T>(
			schema: z.ZodType<T>,
			input: unknown,
		): Effect.Effect<T, GraphQueryError> => {
			const parsed = schema.safeParse(input);
			return parsed.success
				? Effect.succeed(parsed.data)
				: Effect.fail(
						new GraphQueryError({
							reason: "invalid-query",
							message: formatZodIssuesFn(parsed.error, 10),
						}),
					);
		};
		const assertPinsFx = (
			snapshot: Pick<Snapshot, "revision" | "snapshotId">,
			input: {
				revision?: number;
				snapshotId?: string;
			},
		) => {
			if (input.revision !== undefined && input.revision !== snapshot.revision)
				return Effect.fail(
					new GraphQueryError({
						reason: "stale-revision",
						message: `Requested revision ${input.revision}; current project revision is ${snapshot.revision}.`,
					}),
				);
			if (input.snapshotId !== undefined && input.snapshotId !== snapshot.snapshotId)
				return Effect.fail(
					new GraphQueryError({
						reason: "stale-snapshot",
						message:
							"The requested graph snapshot is no longer current. Repeat discovery before continuing or reading operation details.",
					}),
				);
			return Effect.void;
		};
		const readContinuationFx = Effect.fn("ProjectGraph.readContinuationFx")(function* (
			captured: Snapshot,
			token: string | undefined,
			filters: string,
		) {
			if (token === undefined) return undefined;
			const cursor = continuations.get(token);
			if (cursor === undefined) {
				// The session-local sequence distinguishes evicted cursors without retaining their records.
				const issuedSequence = Number.parseInt(token.slice(continuationPrefix.length), 36);
				const expired =
					Number.isSafeInteger(issuedSequence) &&
					issuedSequence > 0 &&
					issuedSequence <= continuationSequence &&
					continuationTokenFn(issuedSequence) === token;
				return yield* Effect.fail(
					new GraphQueryError(
						expired
							? {
									reason: "expired-cursor",
									message: "Graph continuation cursor expired.",
								}
							: {
									reason: "invalid-query",
									message: "Unknown graph continuation cursor.",
								},
					),
				);
			}
			yield* assertPinsFx(captured, cursor);
			if (cursor.filters !== filters)
				return yield* Effect.fail(
					new GraphQueryError({
						reason: "invalid-query",
						message: "Graph continuation filters do not match the original query.",
					}),
				);
			return cursor;
		});

		const queryFx = Effect.fn("ProjectGraph.queryFx")(function* (
			captured: Snapshot,
			input: unknown,
		) {
			const query = yield* parseInputFx(GraphQuerySchema, input);
			yield* assertPinsFx(captured, query);
			return yield* runQueryFx(captured, query);
		});
		const runSearchDiscoveryFx = Effect.fnUntraced(function* (
			captured: Snapshot,
			query: DiscoveryQuery<"search">,
		): Effect.fn.Return<GraphDiscoveryResult> {
			const matches = (yield* captured.searchNodesFx(query.query)).filter(
				(index) =>
					query.nodeKinds === undefined ||
					query.nodeKinds.includes(captured.facts.nodes[index].kind),
			);
			const truncated = matches.length > query.limit;
			return {
				projectId: captured.projectId,
				revision: captured.revision,
				snapshotId: captured.snapshotId,
				status: readQueryStatusFn(matches.length > 0, truncated),
				truncated,
				reasons: truncated
					? [
							"limit",
						]
					: [],
				expansions: 0,
				nodes: matches
					.slice(0, query.limit)
					.map((index) => readGraphDiscoveryNodeFn(captured.facts.nodes[index])),
				edges: [],
				operations: [],
				paths: [],
			};
		});
		const runAuditDiscoveryFx = Effect.fn("ProjectGraph.runAuditDiscoveryFx")(function* (
			captured: Snapshot,
			query: DiscoveryQuery<"audit">,
		): Effect.fn.Return<GraphDiscoveryResult, GraphQueryError> {
			const filters = filterKeyFn(query);
			const continuation = yield* readContinuationFx(captured, query.cursor, filters);
			if (query.itemUids !== undefined) {
				const known = new Set(captured.auditIndex.items.map((item) => item.nodeId));
				const missing = [
					...new Set(query.itemUids),
				].filter((uid) => !known.has(`item:${uid}`));
				if (missing.length > 0)
					return yield* Effect.fail(
						new GraphQueryError({
							reason: "missing-node",
							message: `Unknown authored Item UID(s): ${missing.map(readSingleLineValueFn).join(", ")}.`,
							missingNodeIds: missing.map((uid) => `item:${uid}`),
						}),
					);
			}
			const analysis =
				continuation?.auditAnalysis ??
				(yield* queryGraphAuditFx(captured.auditIndex, query));
			const offset = continuation?.offset ?? 0;
			const matches =
				query.mode === "count"
					? []
					: analysis.audit.matches.slice(offset, offset + query.limit);
			const hasMore =
				query.mode === "list" && offset + matches.length < analysis.audit.matches.length;
			const nextCursor = hasMore
				? yield* issueContinuationFx({
						snapshotId: captured.snapshotId,
						revision: captured.revision,
						filters,
						offset: offset + matches.length,
						auditAnalysis: analysis,
					})
				: undefined;
			const selected = new Set(
				matches.flatMap((entry) => [
					entry.nodeId,
					...entry.facts.flatMap((fact) => (fact.kind === "space" ? fact.nodeIds : [])),
				]),
			);
			const operationIds = new Set(
				matches.flatMap((entry) =>
					entry.facts.flatMap((fact) => (fact.kind === "space" ? [] : fact.operationIds)),
				),
			);
			const projected = readGraphDiscoveryFn(
				{
					projectId: captured.projectId,
					revision: captured.revision,
					status: readQueryStatusFn(analysis.audit.count > 0, !analysis.audit.complete),
					truncated: hasMore || !analysis.audit.complete,
					reasons: [
						...analysis.reasons,
						...(hasMore
							? [
									"limit" as const,
								]
							: []),
					],
					expansions: analysis.expansions,
					nodes: captured.facts.nodes.filter((node) => selected.has(node.id)),
					edges: [],
					paths: [],
					operations: captured.facts.operations.filter((operation) =>
						operationIds.has(operation.id),
					),
				},
				captured.snapshotId,
				captured.discoveryIndex,
			);
			return readOperationReferencesFn(
				{
					...projected,
					audit: structuredClone({
						...analysis.audit,
						matches,
					}),
					...(nextCursor === undefined
						? {}
						: {
								nextCursor,
							}),
				},
				captured,
			);
		});
		const runFlowDiscoveryFx = Effect.fn("ProjectGraph.runFlowDiscoveryFx")(function* (
			captured: Snapshot,
			query: DiscoveryQuery<"flow">,
		): Effect.fn.Return<GraphDiscoveryResult, GraphQueryError> {
			const result = yield* queryGraphFlowFx(captured.operationIndex, query);
			const nodes = new Set([
				query.from,
				query.to,
			]);
			const operationIds = new Set<string>();
			for (const flow of result.flows)
				for (const step of flow.steps) {
					nodes.add(step.from);
					nodes.add(step.to);
					nodes.add(step.owner);
					for (const node of step.evidence.participants) nodes.add(node);
					operationIds.add(step.operationId);
				}
			const projected = readGraphDiscoveryFn(
				{
					projectId: captured.projectId,
					revision: captured.revision,
					status: result.status,
					truncated: result.truncated,
					reasons: result.reasons,
					expansions: result.expansions,
					nodes: captured.facts.nodes.filter((node) => nodes.has(node.id)),
					edges: [],
					paths: [],
					operations: captured.facts.operations.filter((operation) =>
						operationIds.has(operation.id),
					),
				},
				captured.snapshotId,
				captured.discoveryIndex,
			);
			return readOperationReferencesFn(
				{
					...projected,
					flows: result.flows,
				},
				captured,
			);
		});
		const runStructuralDiscoveryFx = Effect.fn("ProjectGraph.runStructuralDiscoveryFx")(
			function* (
				captured: Snapshot,
				query: DiscoveryQuery<"path" | "traverse">,
			): Effect.fn.Return<GraphDiscoveryResult, GraphQueryError> {
				const { snapshotId: _snapshotId, ...studioInput } = query;
				const studioQuery = yield* parseInputFx(GraphQuerySchema, {
					...studioInput,
					detail: "full",
				});
				const result = yield* runQueryFx(captured, studioQuery);
				return readOperationReferencesFn(
					readGraphDiscoveryFn(result, captured.snapshotId, captured.discoveryIndex),
					captured,
				);
			},
		);
		const readPagedCandidatesFx = Effect.fnUntraced(function* (
			captured: Snapshot,
			query: DiscoveryQuery<"connections" | "operations">,
		) {
			let candidates: readonly number[];
			if (query.kind === "connections") {
				candidates = [
					...new Set(
						readAdjacentRowsFn(captured, query.from, query.direction)
							.filter(
								([index, next]) =>
									(query.to === undefined || next === query.to) &&
									(query.kinds === undefined ||
										query.kinds.includes(captured.facts.edges[index].kind)),
							)
							.map(([index]) => index),
					),
				].sort((a, b) => a - b);
			} else {
				const indexes: ReadonlySet<number>[] = [];
				if (query.operationKinds !== undefined)
					indexes.push(
						new Set(
							query.operationKinds.flatMap((kind) => [
								...(captured.operationKinds.get(kind) ?? []),
							]),
						),
					);
				if (query.owner !== undefined)
					indexes.push(captured.owners.get(query.owner) ?? new Set());
				if (query.participant !== undefined)
					indexes.push(
						query.role === undefined
							? (captured.participants.get(query.participant) ?? new Set())
							: (captured.participantRoles.get(
									JSON.stringify([
										query.participant,
										query.role,
									]),
								) ?? new Set()),
					);
				else if (query.role !== undefined)
					indexes.push(captured.roles.get(query.role) ?? new Set());
				indexes.sort((a, b) => a.size - b.size);
				const indexed =
					indexes.length === 0
						? captured.facts.operations.map((_, index) => index)
						: [
								...indexes[0],
							];
				const ordered =
					query.search === undefined
						? indexed.sort((a, b) => a - b)
						: yield* captured.searchOperationsFx(query.search);
				candidates = ordered.filter(
					(index) =>
						indexes.every((values) => values.has(index)) &&
						readOperationFilterFn(
							captured.operationSummaries[index],
							captured.facts.operations[index],
							query.filter,
						),
				);
			}
			return candidates;
		});
		const runAggregatedDiscoveryFx = Effect.fn("ProjectGraph.runAggregatedDiscoveryFx")(
			function* (
				captured: Snapshot,
				query: DiscoveryQuery<"operations">,
				aggregate: NonNullable<GraphOperationsQuerySchema.Type["aggregate"]>,
				candidates: readonly number[],
				offset: number,
				filters: string,
			): Effect.fn.Return<GraphDiscoveryResult, GraphQueryError> {
				const aggregated = yield* aggregateGraphOperationsFx(
					captured.operationSummaries,
					candidates,
					new Map(
						captured.facts.nodes.map((node) => [
							node.id,
							node.title,
						]),
					),
					{
						...query,
						aggregate,
					},
					offset,
				);
				let nextCursor: string | undefined;
				if (aggregated.nextOffset !== undefined) {
					nextCursor = yield* issueContinuationFx({
						snapshotId: captured.snapshotId,
						revision: captured.revision,
						filters,
						offset: aggregated.nextOffset,
					});
				}
				return {
					projectId: captured.projectId,
					revision: captured.revision,
					snapshotId: captured.snapshotId,
					status: readQueryStatusFn(
						aggregated.aggregation.count > 0,
						!aggregated.aggregation.complete,
					),
					truncated: aggregated.reasons.length > 0,
					reasons: aggregated.reasons,
					expansions: aggregated.aggregation.count,
					nodes: [],
					edges: [],
					operations: [],
					paths: [],
					aggregation: aggregated.aggregation,
					...(nextCursor === undefined
						? {}
						: {
								nextCursor,
							}),
				};
			},
		);
		const emitPagedDiscoveryFx = Effect.fn("ProjectGraph.emitPagedDiscoveryFx")(function* (
			captured: Snapshot,
			query: DiscoveryQuery<"connections" | "operations">,
			candidates: readonly number[],
			selected: readonly number[],
			position: number,
			reasons: ReadonlySet<GraphResult["reasons"][number]>,
			expansions: number,
			filters: string,
		): Effect.fn.Return<GraphDiscoveryResult, GraphQueryError> {
			const operations =
				query.kind === "operations"
					? selected.map((index) => captured.facts.operations[index])
					: [];
			const selectedOperationIds = new Set(operations.map((operation) => operation.id));
			const result = readGraphDiscoveryFn(
				{
					projectId: captured.projectId,
					revision: captured.revision,
					status: readQueryStatusFn(selected.length > 0, reasons.size > 0),
					truncated: reasons.size > 0,
					reasons: [
						...reasons,
					].sort(),
					expansions,
					nodes:
						query.kind === "connections"
							? captured.facts.nodes.filter((node) => node.id === query.from)
							: [],
					edges:
						query.kind === "connections"
							? selected.map((index) => captured.facts.edges[index])
							: [],
					operations,
					paths: [],
				},
				captured.snapshotId,
				captured.discoveryIndex,
				query.kind !== "operations" ||
					(query.participant === undefined && query.role === undefined)
					? []
					: captured.operationIndex.participants.filter(
							(participant) =>
								selectedOperationIds.has(participant.operationId) &&
								(query.participant === undefined ||
									participant.nodeId === query.participant) &&
								(query.role === undefined || participant.role === query.role),
						),
			);
			let nextCursor: string | undefined;
			if (position < candidates.length) {
				nextCursor = yield* issueContinuationFx({
					snapshotId: captured.snapshotId,
					revision: captured.revision,
					filters,
					offset: position,
				});
			}
			return readOperationReferencesFn(
				{
					...result,
					...(nextCursor === undefined
						? {}
						: {
								nextCursor,
							}),
				},
				captured,
			);
		});
		const runPagedDiscoveryFx = Effect.fn("ProjectGraph.runPagedDiscoveryFx")(function* (
			captured: Snapshot,
			query: DiscoveryQuery<"connections" | "operations">,
		): Effect.fn.Return<GraphDiscoveryResult, GraphQueryError> {
			const requiredNodes =
				query.kind === "connections"
					? [
							query.from,
							query.to,
						]
					: [
							query.owner,
							query.participant,
						];
			for (const nodeId of requiredNodes) {
				if (nodeId !== undefined && !captured.operationIndex.nodes.has(nodeId))
					return yield* Effect.fail(
						new GraphQueryError({
							reason: "missing-node",
							message: `Unknown graph node ${readSingleLineValueFn(nodeId)}.`,
							missingNodeIds: [
								nodeId,
							],
						}),
					);
			}
			const filters = filterKeyFn(query);
			const continuation = yield* readContinuationFx(captured, query.cursor, filters);
			const offset = continuation?.offset ?? 0;
			const candidates = yield* readPagedCandidatesFx(captured, query);
			if (
				isMatching(
					{
						kind: "operations",
						aggregate: P.not(undefined),
					},
					query,
				)
			)
				return yield* runAggregatedDiscoveryFx(
					captured,
					query,
					query.aggregate,
					candidates,
					offset,
					filters,
				);
			const started = yield* Clock.currentTimeMillis;
			const reasons = new Set<GraphResult["reasons"][number]>();
			const selected: number[] = [];
			let expansions = 0;
			let position = offset;
			for (; position < candidates.length; position++) {
				if (selected.length >= query.limit) {
					reasons.add("limit");
					break;
				}
				if (expansions >= query.maxExpansions) {
					reasons.add("expansions");
					break;
				}
				if (expansions % 64 === 0) {
					yield* Effect.yieldNow;
					if ((yield* Clock.currentTimeMillis) - started >= query.timeoutMs) {
						reasons.add("timeout");
						break;
					}
				}
				expansions++;
				selected.push(candidates[position]);
			}
			return yield* emitPagedDiscoveryFx(
				captured,
				query,
				candidates,
				selected,
				position,
				reasons,
				expansions,
				filters,
			);
		});
		const runDiscoveryFx = Effect.fn("ProjectGraph.runDiscoveryFx")(function* (
			captured: Snapshot,
			input: unknown,
		): Effect.fn.Return<GraphDiscoveryResult, GraphQueryError> {
			const query = yield* parseInputFx(GraphDiscoveryQuerySchema, input);
			yield* assertPinsFx(captured, query);
			return yield* match(query)
				.with(
					{
						kind: "search",
					},
					(query) => runSearchDiscoveryFx(captured, query),
				)
				.with(
					{
						kind: "audit",
					},
					(query) => runAuditDiscoveryFx(captured, query),
				)
				.with(
					{
						kind: "flow",
					},
					(query) => runFlowDiscoveryFx(captured, query),
				)
				.with(
					{
						kind: P.union("path", "traverse"),
					},
					(query) => runStructuralDiscoveryFx(captured, query),
				)
				.otherwise((query) => runPagedDiscoveryFx(captured, query));
		});
		const batchFx = Effect.fn("ProjectGraph.batchFx")(function* (
			captured: Snapshot,
			input: unknown,
		): Effect.fn.Return<GraphBatchResult, GraphQueryError> {
			const request = yield* parseInputFx(GraphBatchQuerySchema, input);
			yield* assertPinsFx(captured, request);
			const nodes = new Map<string, GraphDiscoveryResult["nodes"][number]>();
			const edges = new Map<string, GraphDiscoveryResult["edges"][number]>();
			const operations = new Map<string, GraphDiscoveryResult["operations"][number]>();
			const queries: GraphBatchResult["queries"][number][] = [];
			for (const query of request.queries) {
				const result = yield* Effect.result(runDiscoveryFx(captured, query.query));
				if (result._tag === "Failure") {
					const { reason, message, missingNodeIds } = result.failure;
					queries.push({
						id: query.id,
						status: "unknown",
						truncated: false,
						reasons: [],
						expansions: 0,
						nodeIds: [],
						edgeIds: [],
						operationIds: [],
						paths: [],
						error: {
							reason,
							message,
							...(missingNodeIds === undefined
								? {}
								: {
										missingNodeIds,
									}),
						},
					});
					continue;
				}
				const found = result.success;
				for (const node of found.nodes) nodes.set(node.id, node);
				for (const edge of found.edges) edges.set(edge.id, edge);
				for (const operation of found.operations) operations.set(operation.id, operation);
				queries.push({
					id: query.id,
					status: found.status,
					truncated: found.truncated,
					reasons: found.reasons,
					expansions: found.expansions,
					nodeIds: found.nodes.map((node) => node.id),
					edgeIds: found.edges.map((edge) => edge.id),
					operationIds: found.operations.map((operation) => operation.id),
					paths: found.paths,
					aggregation: found.aggregation,
					audit: found.audit,
					...(found.flows === undefined
						? {}
						: {
								flows: found.flows,
							}),
					...(found.matches === undefined
						? {}
						: {
								matches: found.matches,
							}),
					...(found.nextCursor === undefined
						? {}
						: {
								nextCursor: found.nextCursor,
							}),
				});
			}
			return {
				projectId: captured.projectId,
				revision: captured.revision,
				snapshotId: captured.snapshotId,
				nodes: [
					...nodes.values(),
				],
				edges: [
					...edges.values(),
				],
				operations: [
					...operations.values(),
				],
				queries,
			};
		});
		const readOperationsFx = Effect.fn("ProjectGraph.readOperationsFx")(function* (
			captured: Snapshot,
			input: unknown,
		): Effect.fn.Return<GraphOperationReadResult, GraphQueryError> {
			const request = yield* parseInputFx(GraphOperationReadSchema, input);
			yield* assertPinsFx(captured, request);
			const operations: GraphFacts["operations"][number][] = [];
			const issues: GraphOperationReadResult["issues"][number][] = [];
			for (const operationId of new Set(request.operationIds)) {
				const index = captured.operationByReference.get(operationId);
				if (index === undefined)
					issues.push({
						operationId,
						reason: "missing-operation",
					});
				else
					operations.push({
						...captured.facts.operations[index],
						id: operationId,
					});
			}
			return structuredClone({
				projectId: captured.projectId,
				revision: captured.revision,
				snapshotId: captured.snapshotId,
				operations,
				issues,
			});
		});

		const publishFx = Effect.fn("ProjectGraph.publishFx")(function* (
			project: ProjectPayloadSchema.Type,
		) {
			const captured = yield* captureSnapshotFx(project);
			return {
				projectId: captured.projectId,
				revision: captured.revision,
				snapshotId: captured.snapshotId,
				queryFx: (input) => queryFx(captured, input),
				discoveryFx: (input) => runDiscoveryFx(captured, input),
				batchFx: (input) => batchFx(captured, input),
				readOperationsFx: (input) => readOperationsFx(captured, input),
			} satisfies ProjectGraphSnapshot;
		});
		return {
			publishFx,
		};
	},
);
