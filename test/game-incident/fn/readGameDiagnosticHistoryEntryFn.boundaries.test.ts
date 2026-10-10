import { describe, expect, it } from "vitest";

import {
	readGameDiagnosticHistoryEntryFn,
	readGameDiagnosticRelatedItemsResultFn,
} from "~/game-incident/fn/readGameDiagnosticHistoryEntryFn";
import {
	readGameDiagnosticItemIndexFn,
	readGameDiagnosticItemReferenceFn,
} from "~/game-incident/fn/readGameDiagnosticItemReferenceFn";
import {
	board,
	config,
	deliveryCaseFn,
	historyPropsFn,
	identityRuntimesFn,
	idsFn,
	itemFn,
	jobsFn,
	queueFn,
	runtimeFn,
	sourceConfig,
	transitionFn,
} from "./readGameDiagnosticHistoryEntryFn.boundaries.test/fixture";

describe("diagnostic snapshot identity boundaries", () => {
	it("resolves the first current identity before previous and preserves definition fallbacks", () => {
		const runtimes = identityRuntimesFn();
		const runtimeItemsById = readGameDiagnosticItemIndexFn(runtimes);
		const referenceFn = (runtimeItemId: string | null, itemUid?: string) =>
			readGameDiagnosticItemReferenceFn({
				config,
				runtimeItemsById,
				runtimeItemId,
				itemUid,
			});

		expect(referenceFn("same", "water").definition).toEqual({
			itemUid: "forge",
			title: "forge",
		});
		expect(referenceFn("removed").definition).toEqual({
			itemUid: "water",
			title: "water",
		});
		expect(referenceFn("unconfigured").definition).toEqual({
			itemUid: "removed-uid",
			title: "Runtime fallback",
		});
		expect(referenceFn("missing", "tool")).toEqual({
			runtimeItemId: "missing",
			definition: {
				itemUid: "tool",
				title: "tool",
			},
		});
		expect(referenceFn(null, "tool")).toEqual({
			runtimeItemId: null,
			definition: {
				itemUid: "tool",
				title: "tool",
			},
		});
		expect(referenceFn("missing")).toEqual({
			runtimeItemId: "missing",
			definition: null,
		});
		expect(referenceFn(null, "missing")).toEqual({
			runtimeItemId: null,
			definition: null,
		});
	});

	it("keeps related identity order and deduplicates definitions across removed/current references", () => {
		const transition = transitionFn(
			runtimeFn({
				items: [
					itemFn("current"),
				],
			}),
			runtimeFn({
				items: [
					itemFn("removed", sourceConfig.items.water),
				],
			}),
		);
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			transition,
			value: new Error("failure", {
				cause: {
					sourceItemId: "removed",
					ownerItemId: "current",
					duplicate: {
						itemId: "removed",
					},
					missingItemId: "missing",
					ownerItemUid: "forge",
					sourceItemUid: "water",
					targetItemUid: "tool",
					unknownItemUid: "unknown",
				},
			}),
		});
		expect(
			result.items.map(({ runtimeItemId, definition }) => [
				runtimeItemId,
				definition?.itemUid ?? null,
			]),
		).toEqual([
			[
				"removed",
				"water",
			],
			[
				"current",
				"forge",
			],
			[
				"missing",
				null,
			],
			[
				null,
				"tool",
			],
			[
				null,
				null,
			],
		]);
		expect(result.truncated).toBe(false);
	});

	it.each([
		100,
		101,
	])("bounds %i related identities without hiding overflow", (count) => {
		const ids = idsFn(count);
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			transition: transitionFn(runtimeFn()),
			value: ids.map((itemId) => ({
				itemId,
			})),
		});
		expect(result.items.map(({ runtimeItemId }) => runtimeItemId)).toEqual(ids.slice(0, 100));
		expect(result.truncated).toBe(count > 100);
	});

	it("checks authored UID deduplication after exactly 100 resolved runtime references", () => {
		const ids = idsFn(100);
		const transition = transitionFn(
			runtimeFn({
				items: ids.map((id) => itemFn(id)),
			}),
		);
		const value = {
			items: ids.map((itemId) => ({
				itemId,
			})),
			itemUid: "forge",
		};
		const deduplicated = readGameDiagnosticRelatedItemsResultFn({
			config,
			transition,
			value,
		});
		const overflow = readGameDiagnosticRelatedItemsResultFn({
			config,
			transition,
			value: {
				...value,
				targetItemUid: "water",
			},
		});
		expect(deduplicated.items.map(({ runtimeItemId }) => runtimeItemId)).toEqual(ids);
		expect(deduplicated.items.every(({ definition }) => definition?.itemUid === "forge")).toBe(
			true,
		);
		expect(deduplicated.truncated).toBe(false);
		expect(overflow.items).toEqual(deduplicated.items);
		expect(overflow.truncated).toBe(true);
	});
});

describe("diagnostic history delta boundaries", () => {
	it("does not manufacture initial deltas from populated jobs and queue", () => {
		const ids = idsFn(101);
		const entry = readGameDiagnosticHistoryEntryFn(
			historyPropsFn(
				runtimeFn({
					jobs: jobsFn(ids),
					jobQueue: queueFn(ids),
				}),
				null,
			),
		);
		expect(entry).toMatchObject({
			initial: true,
			jobCount: 101,
			queueCount: 101,
			jobsAdded: [],
			jobsRemoved: [],
			queueAdded: [],
			queueRemoved: [],
			truncated: false,
		});
	});

	it("compares the whole ID corpus before bounding and retains source delta order", () => {
		const shared = idsFn(101, "shared");
		const currentIds = [
			"new:last-sort",
			...shared,
			"new:first-sort",
		];
		const previousIds = [
			"old:last-sort",
			...shared.slice().reverse(),
			"old:first-sort",
		];
		const entry = readGameDiagnosticHistoryEntryFn(
			historyPropsFn(
				runtimeFn({
					jobs: jobsFn(currentIds),
					jobQueue: queueFn(currentIds),
				}),
				runtimeFn({
					jobs: jobsFn(previousIds),
					jobQueue: queueFn(previousIds),
				}),
			),
		);
		expect(entry.jobsAdded.map(({ jobId }) => jobId)).toEqual([
			"new:last-sort",
			"new:first-sort",
		]);
		expect(entry.jobsRemoved.map(({ jobId }) => jobId)).toEqual([
			"old:last-sort",
			"old:first-sort",
		]);
		expect(entry.queueAdded.map(({ requestId }) => requestId)).toEqual([
			"new:last-sort",
			"new:first-sort",
		]);
		expect(entry.queueRemoved.map(({ requestId }) => requestId)).toEqual([
			"old:last-sort",
			"old:first-sort",
		]);
		expect(entry.truncated).toBe(false);
	});

	it.each([
		100,
		101,
	])("bounds %i real additions and removals after ID comparison", (count) => {
		const added = idsFn(count, "added");
		const removed = idsFn(count, "removed");
		const entry = readGameDiagnosticHistoryEntryFn(
			historyPropsFn(
				runtimeFn({
					jobs: jobsFn(added),
					jobQueue: queueFn(added),
				}),
				runtimeFn({
					items: [
						itemFn("owner", sourceConfig.items.water),
					],
					jobs: jobsFn(removed),
					jobQueue: queueFn(removed),
				}),
			),
		);
		expect(entry.jobsAdded.map(({ jobId }) => jobId)).toEqual(added.slice(0, 100));
		expect(entry.jobsRemoved.map(({ jobId }) => jobId)).toEqual(removed.slice(0, 100));
		expect(entry.queueAdded.map(({ requestId }) => requestId)).toEqual(added.slice(0, 100));
		expect(entry.queueRemoved.map(({ requestId }) => requestId)).toEqual(removed.slice(0, 100));
		expect(entry.jobsRemoved[0]?.owner.definition?.itemUid).toBe("forge");
		expect(entry.truncated).toBe(count > 100);
	});

	it("sorts changed default owners and retains delivery order and endpoint choice", () => {
		const { props, outgoing, returning } = deliveryCaseFn();
		const entry = readGameDiagnosticHistoryEntryFn(props);
		expect(
			entry.defaultLinesChanged.map(({ owner, previousLineUid, lineUid }) => [
				owner.runtimeItemId,
				owner.definition?.itemUid ?? null,
				previousLineUid,
				lineUid,
			]),
		).toEqual([
			[
				"a",
				"forge",
				"line:old",
				"line:new",
			],
			[
				"removed",
				"water",
				"line:old",
				null,
			],
			[
				"z",
				null,
				null,
				"line:z",
			],
		]);
		expect(
			entry.deliveries.map(({ item, phase, endpoint }) => ({
				id: item.runtimeItemId,
				phase,
				endpoint,
			})),
		).toEqual([
			{
				id: "returning",
				phase: "returning",
				endpoint: returning.location.returnFrom,
			},
			{
				id: "outgoing",
				phase: "outbound",
				endpoint: outgoing.location.target,
			},
		]);
		expect(entry.deliveries[1]?.origin).toEqual({
			...board,
			diagnosticNotes: idsFn(100),
		});
		expect(entry.truncated).toBe(true);
	});

	it.each([
		100,
		101,
	])("bounds %i default changes and deliveries with exact overflow marking", (count) => {
		const ids = idsFn(count).sort((left, right) => left.localeCompare(right));
		const items = ids.map((id) => ({
			...itemFn(id),
			location: {
				scope: "delivery" as const,
				phase: "returning" as const,
				generation: 0,
				remainingDurationMs: 50,
				origin: board,
				returnFrom: board,
			},
		}));
		const entry = readGameDiagnosticHistoryEntryFn(
			historyPropsFn(
				runtimeFn({
					items,
					defaultLineByOwnerItemId: Object.fromEntries(
						ids
							.slice()
							.reverse()
							.map((id) => [
								id,
								"line:new",
							]),
					),
				}),
			),
		);
		expect(entry.defaultLinesChanged.map(({ owner }) => owner.runtimeItemId)).toEqual(
			ids.slice(0, 100),
		);
		expect(entry.deliveries.map(({ item }) => item.runtimeItemId)).toEqual(ids.slice(0, 100));
		expect(entry.truncated).toBe(count > 100);
	});
});
