import { timeConditions } from "~test/condition/support/timeConditions";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { readItemConnectionQueryFn } from "~/graph/fn/readItemConnectionQueryFn";
import { auditProjectFn, factualAuditProjectFn } from "./graphAudit.test/fixtures";

it("distinguishes disconnected items, rule references, authored sources, usage and behavior", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = auditProjectFn();
	const audited = async (audit: string) =>
		(
			await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							kind: "audit",
							audit,
						}),
					),
				),
			)
		).audit!.matches.map((m) => m.nodeId);
	expect(await audited("dangling")).toEqual([
		"item:forgotten",
		"item:forgottenOther",
	]);
	expect(await audited("reference-only")).toEqual([
		"item:reference",
	]);
	const appearances = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((snapshot) =>
					snapshot.queryFx(readItemConnectionQueryFn("reference", "references")),
				),
			),
	);
	expect(
		appearances.edges.map(({ kind, source, operationId }) => ({
			kind,
			source,
			operationId,
		})),
	).toEqual(
		expect.arrayContaining([
			{
				kind: "item-material",
				source: [
					"items",
					"reference",
					"artwork",
					"alternatives",
					0,
					"materialUid",
				],
				operationId: undefined,
			},
			{
				kind: "artwork-condition",
				source: [
					"items",
					"reference",
					"artwork",
					"alternatives",
					0,
					"conditionUid",
				],
				operationId: undefined,
			},
		]),
	);
	expect(await audited("no-producer")).toEqual([
		"item:factory",
		"item:forgotten",
		"item:forgottenOther",
		"item:material",
		"item:reference",
		"item:root",
		"item:templateOnly",
	]);
	expect(await audited("source-only")).toEqual([
		"item:factory",
		"item:root",
		"item:templateOnly",
	]);
	expect(await audited("no-usage")).toContain("item:reference");
	expect(await audited("no-usage")).not.toContain("item:material");
	expect(await audited("no-behavior")).toContain("item:material");
	expect(await audited("no-behavior")).not.toContain("item:root");
	const catalog = await Effect.runPromise(
		graph.publishFx({
			...project,
			config: {
				...project.config,
				itemById: new Map([
					...project.config.itemById,
					[
						"root",
						{
							...requireConfigItem(project.config, "root"),
							conditions: [
								...timeConditions.conditions,
								{
									uid: "condition:" + "catalog-references",
									title: "Catalog references",
									root: {
										type: "group" as const,
										operator: "and" as const,
										uid: "catalog-references",
										title: "Catalog references",
										children: [
											"forgotten",
											"material",
											"root",
										].map((itemUid) => ({
											type: "range" as const,
											min: 1,
											query: {
												selector: {
													type: "item" as const,
													itemUid,
												},
												distance: "far" as const,
											},
											not: false,
										})),
										not: false,
									},
								},
							],
						},
					],
				]),
			},
		}),
	);
	const references = await Effect.runPromise(
		catalog.discoveryFx({
			kind: "audit",
			audit: "reference-only",
		}),
	);
	expect(references.audit?.matches.map(({ nodeId }) => nodeId)).toEqual([
		"item:forgotten",
		"item:reference",
	]);
	const catalogOnly = references.audit?.matches.find(({ nodeId }) => nodeId === "item:forgotten");
	expect(catalogOnly?.facts).toEqual(
		expect.arrayContaining(
			[
				"reference",
				"producer",
				"usage",
			].map((kind) => ({
				kind,
				count: 0,
				operationIds: [],
			})),
		),
	);
	const connections = await Effect.runPromise(
		catalog.discoveryFx({
			kind: "connections",
			from: "item:forgotten",
			direction: "both",
		}),
	);
	expect(connections.edges).toHaveLength(1);
	expect(connections.edges[0]?.kind).toBe("rule-reference");
	expect(connections.operations).toEqual([]);
	const count = await Effect.runPromise(
		catalog.discoveryFx({
			kind: "audit",
			audit: "reference-only",
			mode: "count",
			itemUids: [
				"forgotten",
				"material",
				"root",
			],
		}),
	);
	expect(count.audit).toEqual({
		matches: [],
		count: 1,
		complete: true,
	});
});

it("pins stable audit pages and detached counts to their mode and exact snapshot", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = auditProjectFn();
	const query = {
		kind: "audit",
		audit: "dangling",
		limit: 1,
	};
	const first = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(query))),
	);
	expect(first.audit).toMatchObject({
		count: 2,
		complete: true,
	});
	expect(first.audit!.matches).toHaveLength(1);
	expect(first.nextCursor).toBeDefined();
	// A caller cannot mutate the frozen analysis retained by its continuation.
	Reflect.set(first.audit!.matches, "length", 0);
	const second = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...query,
					cursor: first.nextCursor,
					snapshotId: first.snapshotId,
					revision: first.revision,
				}),
			),
		),
	);
	expect(second.audit?.matches[0].nodeId).toBe("item:forgottenOther");
	expect(second.truncated).toBe(false);
	const count = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...query,
					mode: "count",
				}),
			),
		),
	);
	expect(count.audit).toEqual({
		matches: [],
		count: 2,
		complete: true,
	});
	expect(count.nodes).toEqual([]);
	for (const change of [
		{
			audit: "no-usage",
		},
		{
			mode: "count",
		},
	]) {
		const failure = await Effect.runPromise(
			graph
				.publishFx(project)
				.pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							...query,
							...change,
							cursor: first.nextCursor,
						}),
					),
				)
				.pipe(Effect.flip),
		);
		expect(failure.reason).toBe("invalid-query");
	}
	requireConfigItem(project.config, "forgotten").title = "Renamed orphan";
	const stale = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...query,
						cursor: first.nextCursor,
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(stale.reason).toBe("stale-snapshot");
});

it("audits exact Item scopes with whole-project relationship evidence and scope-bound pages", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = auditProjectFn();
	const scoped = {
		kind: "audit",
		audit: "dangling",
		itemUids: [
			"forgottenOther",
			"forgotten",
			"forgotten",
		],
		limit: 1,
	};
	const first = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(scoped))),
	);
	expect(first.audit).toMatchObject({
		count: 2,
		complete: true,
	});
	expect(first.audit!.matches.map(({ nodeId }) => nodeId)).toEqual([
		"item:forgotten",
	]);
	const next = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...scoped,
					itemUids: [
						"forgotten",
						"forgottenOther",
					],
					cursor: first.nextCursor,
					revision: first.revision,
					snapshotId: first.snapshotId,
				}),
			),
		),
	);
	expect(next.audit!.matches.map(({ nodeId }) => nodeId)).toEqual([
		"item:forgottenOther",
	]);
	const count = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...scoped,
					mode: "count",
				}),
			),
		),
	);
	expect(count.audit).toEqual({
		matches: [],
		count: 2,
		complete: true,
	});
	const changed = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...scoped,
						itemUids: [
							"forgotten",
						],
						cursor: first.nextCursor,
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(changed.reason).toBe("invalid-query");
	const produced = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "audit",
					audit: "no-producer",
					itemUids: [
						"finished",
					],
				}),
			),
		),
	);
	expect(produced.audit).toEqual({
		matches: [],
		count: 0,
		complete: true,
	});
	const interrupted = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...scoped,
					mode: "count",
					maxExpansions: 1,
				}),
			),
		),
	);
	expect(interrupted.audit?.complete).toBe(false);
	expect(interrupted.reasons).toContain("expansions");
	for (const itemUids of [
		[],
		[
			"forgotten",
			"unknown",
		],
	]) {
		const failure = await Effect.runPromise(
			graph
				.publishFx(project)
				.pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							kind: "audit",
							audit: "dangling",
							itemUids,
						}),
					),
				)
				.pipe(Effect.flip),
		);
		expect(failure.reason).toBe(itemUids.length === 0 ? "invalid-query" : "missing-node");
	}
	const remaining = new Map(project.config.itemById);
	remaining.delete("forgotten");
	project.config = {
		...project.config,
		itemById: remaining,
	};
	const stale = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...scoped,
						cursor: first.nextCursor,
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(stale.reason).toBe("stale-snapshot");
});
it("keeps configuration-only items visible while separating production, usage and behavior", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = factualAuditProjectFn();
	const inspectFn = async (audit: string) =>
		(
			await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							kind: "audit",
							audit,
							limit: 100,
						}),
					),
				),
			)
		).audit!;
	const dangling = await inspectFn("dangling");
	expect(dangling.matches.map(({ nodeId }) => nodeId)).toEqual([
		"item:emptyClock",
		"item:emptyLifetime",
		"item:emptyLine",
	]);
	const usage = await inspectFn("no-usage");
	const behavior = await inspectFn("no-behavior");
	for (const id of [
		"item:activeClock",
		"item:battery",
	])
		expect(usage.matches.map(({ nodeId }) => nodeId)).toContain(id);
	expect(behavior.matches.map(({ nodeId }) => nodeId)).toContain("item:battery");
	expect(behavior.matches.map(({ nodeId }) => nodeId)).not.toContain("item:activeClock");
	const battery = behavior.matches.find(({ nodeId }) => nodeId === "item:battery")!;
	expect(battery.facts).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "producer",
				count: 4,
			}),
			expect.objectContaining({
				kind: "configuration-only",
				count: 1,
			}),
		]),
	);
	const producers = battery.facts.find((fact) => fact.kind === "producer")!;
	if (producers.kind !== "space") expect(producers.operationIds).toHaveLength(3);
	const unproduced = await inspectFn("no-producer");
	expect(unproduced.matches.map(({ nodeId }) => nodeId)).not.toContain("item:battery");
	const templateOnly = unproduced.matches.find(({ nodeId }) => nodeId === "item:templateOnly")!;
	expect(templateOnly.facts).toContainEqual({
		kind: "space",
		count: 1,
		nodeIds: [
			"space:Unused",
		],
	});
	expect((await inspectFn("reference-only")).matches.map(({ nodeId }) => nodeId)).toEqual([
		"item:reference",
	]);
});

it("counts Apply/Receive participants without counting mere operation ownership as usage", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = factualAuditProjectFn();
	project.config.itemById.get("receiver")!.interactions![0]!.selector = {
		type: "item",
		itemUid: "reference",
	};
	const result = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "audit",
					audit: "no-usage",
					limit: 100,
				}),
			),
		),
	);
	const unused = result.audit!.matches.map(({ nodeId }) => nodeId);
	for (const item of [
		"interactionSource",
		"interactionTarget",
		"receiver",
		"reference",
	])
		expect(unused).not.toContain(`item:${item}`);
	expect(unused).toContain("item:factory");
});
