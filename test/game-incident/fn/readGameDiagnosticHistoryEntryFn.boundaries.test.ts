import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { describe, expect, it } from "vitest";
import { readGameDiagnosticRelatedItemsResultFn } from "~/game-incident/fn/readGameDiagnosticRelatedItemsResultFn";
import { readGameDiagnosticItemReferenceFn } from "~/game-incident/fn/readGameDiagnosticItemReferenceFn";
import {
	config,
	definitionIndexFn,
	idsFn,
	sourceConfig,
} from "~test/game-incident/fn/readGameDiagnosticHistoryEntryFn.boundaries.test/fixture";
describe("diagnostic snapshot identity boundaries", () => {
	it("skips accessors without executing them or losing readable related identities", () => {
		let reads = 0;
		const value = Object.defineProperty(
			{
				itemId: 2,
			},
			"targetItemId",
			{
				enumerable: true,
				get: () => {
					reads += 1;
					throw new Error("Diagnostic accessor must not run");
				},
			},
		);
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById: definitionIndexFn(),
			value,
		});
		expect(reads).toBe(0);
		expect(result).toMatchObject({
			items: [
				{
					runtimeItemId: 2,
					definition: {
						itemUid: U.forge,
					},
				},
			],
			truncated: true,
		});
	});

	it("bounds deep causes without replacing the failure or hiding truncation", () => {
		let cause: unknown = {
			itemId: 7,
		};
		for (let depth = 0; depth < 100; depth += 1) {
			cause = new Error("Nested cause", {
				cause,
			});
		}
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById: definitionIndexFn(),
			value: {
				itemId: 2,
				cause,
			},
		});
		expect(result.items.map(({ runtimeItemId }) => runtimeItemId)).toEqual([
			2,
		]);
		expect(result.truncated).toBe(true);
	});

	it("treats a throwing Proxy ownKeys trap as unavailable relation evidence", () => {
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById: definitionIndexFn(),
			value: new Proxy(
				{
					itemId: 2,
				},
				{
					ownKeys: () => {
						throw new Error("Unreadable diagnostic object");
					},
				},
			),
		});
		expect(result).toEqual({
			items: [],
			truncated: true,
		});
	});

	it("bounds reflection work on a wide unknown object and records omitted evidence", () => {
		let propertyReads = 0;
		const value = new Proxy(
			{},
			{
				ownKeys: () =>
					Array.from(
						{
							length: 10_001,
						},
						(_, index) => `field:${index}`,
					),
				getOwnPropertyDescriptor: () => {
					propertyReads += 1;
					return {
						configurable: true,
						enumerable: true,
						value: null,
					};
				},
			},
		);
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById: definitionIndexFn(),
			value,
		});
		expect(propertyReads).toBeLessThan(10_001);
		expect(result).toEqual({
			items: [],
			truncated: true,
		});
	});

	it("resolves wide numeric IDs through long relation keys without truncation or aliasing", () => {
		const nearbyId = 2 ** 32 + 1;
		const exactId = Number.MAX_SAFE_INTEGER;
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById: definitionIndexFn([
				[
					nearbyId,
					sourceConfig.items[U.forge],
				],
				[
					exactId,
					sourceConfig.items[U.water],
				],
			]),
			value: {
				[`${"owner".repeat(30)}ItemId`]: exactId,
			},
		});
		expect(result).toEqual({
			items: [
				{
					runtimeItemId: exactId,
					definition: {
						itemUid: U.water,
						title: "water",
					},
				},
			],
			truncated: false,
		});
	});

	it("keeps non-enumerable Error cause before aggregate errors and custom fields", () => {
		const value = Object.assign(
			new AggregateError(
				[
					{
						itemId: 8,
						itemUid: U.water,
					},
				],
				"Failure",
				{
					cause: {
						itemId: 9,
					},
				},
			),
			{
				itemId: 10,
				itemUid: U.tool,
			},
		);
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById: definitionIndexFn(),
			value,
		});
		expect(
			result.items.map(
				({ runtimeItemId, definition }) => runtimeItemId ?? definition?.itemUid,
			),
		).toEqual([
			9,
			8,
			10,
			U.water,
			U.tool,
		]);
		expect(result.truncated).toBe(false);
	});

	it("resolves the supplied exact identity and preserves canonical and explicit definition fallbacks", () => {
		const runtimeItemsById = definitionIndexFn([
			[
				3,
				{
					...sourceConfig.items[U.forge],
					title: "stale runtime title",
				},
			],
			[
				5,
				sourceConfig.items[U.water],
			],
			[
				4,
				{
					...sourceConfig.items[U.tool],
					uid: 14,
					title: "Definition fallback",
				},
			],
		]);
		const referenceFn = (runtimeItemId: number | null, itemUid?: number) =>
			readGameDiagnosticItemReferenceFn({
				config,
				runtimeItemsById,
				runtimeItemId,
				itemUid,
			});

		expect(referenceFn(3, U.water).definition).toEqual({
			itemUid: U.forge,
			title: "forge",
		});
		expect(referenceFn(5).definition).toEqual({
			itemUid: U.water,
			title: "water",
		});
		expect(referenceFn(4).definition).toEqual({
			itemUid: 14,
			title: "Definition fallback",
		});
		expect(referenceFn(6, U.tool)).toEqual({
			runtimeItemId: 6,
			definition: {
				itemUid: U.tool,
				title: "tool",
			},
		});
		expect(referenceFn(null, U.tool)).toEqual({
			runtimeItemId: null,
			definition: {
				itemUid: U.tool,
				title: "tool",
			},
		});
		expect(referenceFn(6)).toEqual({
			runtimeItemId: 6,
			definition: null,
		});
		expect(referenceFn(null, 99)).toEqual({
			runtimeItemId: null,
			definition: null,
		});
	});

	it("bounds related identities without hiding overflow", () => {
		const count = 101;
		const ids = idsFn(count);
		const result = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById: definitionIndexFn(),
			value: ids.map((itemId) => ({
				itemId,
			})),
		});
		expect(result.items.map(({ runtimeItemId }) => runtimeItemId)).toEqual(ids.slice(0, 100));
		expect(result.truncated).toBe(count > 100);
	});

	it("checks authored UID deduplication after exactly 100 resolved runtime references", () => {
		const ids = idsFn(100);
		const runtimeItemsById = definitionIndexFn(
			ids.map((id) => [
				id,
				sourceConfig.items[U.forge],
			]),
		);
		const value = {
			items: ids.map((itemId) => ({
				itemId,
			})),
			itemUid: U.forge,
		};
		const deduplicated = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById,
			value,
		});
		const overflow = readGameDiagnosticRelatedItemsResultFn({
			config,
			runtimeItemsById,
			value: {
				...value,
				targetItemUid: U.water,
			},
		});
		expect(deduplicated.items.map(({ runtimeItemId }) => runtimeItemId)).toEqual(ids);
		expect(deduplicated.items.every(({ definition }) => definition?.itemUid === U.forge)).toBe(
			true,
		);
		expect(deduplicated.truncated).toBe(false);
		expect(overflow.items).toEqual(deduplicated.items);
		expect(overflow.truncated).toBe(true);
	});
});
