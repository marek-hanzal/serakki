import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { searchProjectFn } from "./graphOperationIndex.test/fixtures";

vi.mock("~/fuzzy-search/fn/createFuzzySearchFn", async (importOriginal) => {
	const actual = await importOriginal<typeof import("~/fuzzy-search/fn/createFuzzySearchFn")>();
	return {
		...actual,
		createFuzzySearchFn: vi.fn(actual.createFuzzySearchFn),
	};
});

beforeEach(() => {
	vi.mocked(createFuzzySearchFn).mockClear();
});

it("defers fuzzy indexes through publication, structural reads and rejected search admission", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const snapshot = await Effect.runPromise(graph.publishFx(searchProjectFn()));
	await Effect.runPromise(
		snapshot.queryFx({
			kind: "node",
			from: "item:A",
		}),
	);
	const listed = await Effect.runPromise(
		snapshot.discoveryFx({
			kind: "operations",
		}),
	);
	await Effect.runPromise(
		snapshot.readOperationsFx({
			revision: snapshot.revision,
			snapshotId: snapshot.snapshotId,
			operationIds: [
				listed.operations[0].id,
			],
		}),
	);
	await Effect.runPromise(
		snapshot.batchFx({
			queries: [
				{
					id: "connections",
					query: {
						kind: "connections",
						from: "item:A",
					},
				},
				{
					id: "operations",
					query: {
						kind: "operations",
					},
				},
			],
		}),
	);
	const rejected = await Effect.runPromise(
		snapshot
			.discoveryFx({
				kind: "operations",
				search: {
					text: "Digest",
					scope: "title",
				},
				snapshotId: "another-snapshot",
			})
			.pipe(Effect.flip),
	);
	expect(rejected.reason).toBe("stale-snapshot");
	expect(createFuzzySearchFn).not.toHaveBeenCalled();
});

it("builds each search scope once and shares the indexes with rematerialized readers and batches", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = searchProjectFn();
	const snapshot = await Effect.runPromise(graph.publishFx(project));
	const queries = [
		{
			kind: "operations",
			search: {
				text: "Digest",
				scope: "title",
			},
		},
		{
			kind: "operations",
			search: {
				text: "Beagle Puppy",
				scope: "owner",
			},
		},
		{
			kind: "operations",
			search: {
				text: "Bio-Waste",
				scope: "participant",
			},
		},
		{
			kind: "operations",
			search: {
				text: "Plague Exposure",
				scope: "all",
			},
		},
	];
	for (const [index, query] of queries.entries()) {
		const first = await Effect.runPromise(snapshot.discoveryFx(query));
		expect(first.operations.length).toBeGreaterThan(0);
		expect(createFuzzySearchFn).toHaveBeenCalledTimes(index + 1);
		expect(await Effect.runPromise(snapshot.discoveryFx(query))).toEqual(first);
		expect(createFuzzySearchFn).toHaveBeenCalledTimes(index + 1);
	}
	const nodeQuery = {
		kind: "search",
		query: "Beagle Puppy",
	};
	const nodes = await Effect.runPromise(snapshot.discoveryFx(nodeQuery));
	expect(nodes.nodes[0].id).toBe("item:A");
	expect(createFuzzySearchFn).toHaveBeenCalledTimes(5);
	const rematerialized = await Effect.runPromise(graph.publishFx(structuredClone(project)));
	expect(rematerialized.snapshotId).toBe(snapshot.snapshotId);
	const batch = await Effect.runPromise(
		rematerialized.batchFx({
			queries: [
				...queries.map((query, index) => ({
					id: `scope-${index}`,
					query,
				})),
				{
					id: "nodes",
					query: nodeQuery,
				},
			],
		}),
	);
	expect(batch.queries.every((query) => query.error === undefined)).toBe(true);
	expect(createFuzzySearchFn).toHaveBeenCalledTimes(5);
});

it("builds a captured reader's first search from detached terms after caller mutation and replacement", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = searchProjectFn();
	const owner = requireConfigItem(project.config, "A");
	const participant = requireConfigItem(project.config, "B");
	const line = owner.lines.find((candidate) => candidate.uid === "c");
	if (line === undefined) throw new Error("Missing fixture line.");
	owner.keywords = "tangerine";
	const original = await Effect.runPromise(graph.publishFx(project));
	owner.title = "Zinc Observatory";
	owner.keywords = "obsidian";
	participant.title = "Jade Monolith";
	line.title = "Quartz Ledger";
	const replacement = await Effect.runPromise(graph.publishFx(project));
	expect(replacement.revision).toBe(original.revision);
	expect(replacement.snapshotId).not.toBe(original.snapshotId);
	owner.title = "Orchid Basin";
	owner.keywords = "saffron";
	participant.title = "Solar Meridian";
	line.title = "Neon Orbital";
	expect(createFuzzySearchFn).not.toHaveBeenCalled();
	for (const terms of [
		{
			reader: original,
			node: "tangerine",
			owner: "Beagle Puppy",
			participant: "Bio-Waste",
			title: "Plague Exposure",
		},
		{
			reader: replacement,
			node: "obsidian",
			owner: "Zinc Observatory",
			participant: "Jade Monolith",
			title: "Quartz Ledger",
		},
	]) {
		const nodes = await Effect.runPromise(
			terms.reader.discoveryFx({
				kind: "search",
				query: terms.node,
			}),
		);
		expect(
			nodes.nodes.map((node) => [
				node.id,
				node.title,
			]),
		).toEqual([
			[
				"item:A",
				terms.owner,
			],
		]);
		for (const [scope, text] of [
			[
				"title",
				terms.title,
			],
			[
				"owner",
				terms.owner,
			],
			[
				"participant",
				terms.participant,
			],
		]) {
			const result = await Effect.runPromise(
				terms.reader.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					search: {
						text,
						scope,
					},
				}),
			);
			expect(result.operations.some((operation) => operation.title === terms.title)).toBe(
				true,
			);
		}
	}
	expect(createFuzzySearchFn).toHaveBeenCalledTimes(8);
});
