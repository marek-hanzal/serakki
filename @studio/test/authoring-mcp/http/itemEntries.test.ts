// long-file: 356 lines; one Item entry contract on one seeded fixture: addressed reads, a multi-Item edit commit, the delete-last rule and addressed rejections without publication.
import { afterEach, expect, it, vi } from "vitest";
import { ItemMutationReceiptSchema } from "~studio/authoring-mcp/schema/ItemMutationReceiptSchema";
import { cleanupMcpHarnesses, readMcpProjectTokenFn } from "./support/createMcpHarness";
import { toolErrorFn, toolJsonFn } from "./support/toolText";
import {
	ItemEntryTestUids as U,
	condition,
	counter,
	setupFn,
	wash,
} from "./itemEntries.test/fixture";

afterEach(cleanupMcpHarnesses);

it("reads one addressed entry or a collection index without the rest of the Item", async () => {
	const { before, beforeToken, readItemFn } = await setupFn();
	const lines = before.config.itemById.get(U.forge)?.production?.lines;
	expect(
		toolJsonFn(
			await readItemFn({
				itemUid: U.forge,
				at: "production.lines",
				uid: U.slowLine,
			}),
		),
	).toEqual({
		token: beforeToken,
		itemUid: U.forge,
		at: "production.lines",
		uid: U.slowLine,
		value: lines?.[1],
	});
	expect(
		toolJsonFn(
			await readItemFn({
				itemUid: U.forge,
				at: "production.lines",
			}),
		),
	).toEqual({
		token: beforeToken,
		itemUid: U.forge,
		at: "production.lines",
		entries: [
			{
				uid: U.line,
				title: "Run",
			},
			{
				uid: U.slowLine,
				title: "Slow",
			},
			{
				uid: U.thirdLine,
				title: "Third",
			},
		],
	});
	expect(
		toolJsonFn(
			await readItemFn({
				itemUid: U.water,
				at: "interactions",
			}),
		),
	).toMatchObject({
		entries: [
			{
				uid: U.wash,
				title: 'apply item "forge"',
			},
		],
	});
	expect(
		toolErrorFn(
			await readItemFn({
				itemUid: U.forge,
				at: "conditions",
				uid: U.ready,
			}),
		).message,
	).toContain(`Item ${U.forge}, conditions ${U.ready}: Entry does not exist`);
});

it("applies ordered Line, Condition and Interaction edits on several Items against the final candidate in one commit", async () => {
	const { before, beforeToken, client, repository, notifyFn, editFn, readProjectFn } =
		await setupFn();
	const forge = before.config.itemById.get(U.forge);
	const water = before.config.itemById.get(U.water);
	const [line, slow] = forge?.production?.lines ?? [];
	if (forge === undefined || water === undefined || line === undefined || slow === undefined)
		throw new Error("Missing fixture Items.");
	const created = {
		...line,
		uid: U.newLine,
		title: "New",
		runWhile: U.ready,
	};
	const soak = {
		...wash,
		uid: U.soak,
	};
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const response = await editFn([
		{
			itemUid: U.forge,
			edits: [
				// The Line binds a Condition that a later edit creates.
				{
					operation: "create",
					at: "production.lines",
					value: created,
				},
				{
					operation: "replace",
					at: "production.lines",
					value: {
						...slow,
						runtimeMs: 2500,
					},
				},
				{
					operation: "delete",
					at: "production.lines",
					uid: U.thirdLine,
				},
				{
					operation: "order",
					at: "production.lines",
					uids: [
						U.newLine,
						U.line,
						U.slowLine,
					],
				},
				{
					operation: "create",
					at: "conditions",
					value: condition,
				},
			],
		},
		{
			itemUid: U.water,
			patch: {
				title: "Changed water",
			},
			edits: [
				{
					operation: "replace",
					at: "interactions",
					value: {
						...wash,
						on: "receive",
					},
				},
				{
					operation: "create",
					at: "interactions",
					value: soak,
				},
			],
		},
	]);
	const receipt = ItemMutationReceiptSchema.parse(toolJsonFn(response));
	expect(receipt).toEqual({
		itemUids: [
			U.forge,
			U.water,
		],
		token: await readMcpProjectTokenFn(client),
	});
	expect(receipt.token).not.toBe(beforeToken);
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(before.projectId);
	const after = await readProjectFn();
	expect(after.config.itemById.get(U.forge)).toEqual({
		...forge,
		conditions: [
			...forge.conditions,
			condition,
		],
		production: {
			lines: [
				created,
				line,
				{
					...slow,
					runtimeMs: 2500,
				},
			],
		},
	});
	expect(after.config.itemById.get(U.water)).toEqual({
		...water,
		title: "Changed water",
		interactions: [
			{
				...wash,
				on: "receive",
			},
			soak,
		],
	});
	expect(after.config.itemById.get(U.tool)).toEqual(before.config.itemById.get(U.tool));
});

it("removes the Interval and Interaction fields when their last entry is deleted", async () => {
	const { editFn, readProjectFn } = await setupFn();
	expect(
		toolJsonFn(
			await editFn([
				{
					itemUid: U.forge,
					edits: [
						{
							operation: "delete",
							at: "interval",
							uid: U.interval,
						},
					],
				},
				{
					itemUid: U.water,
					edits: [
						{
							operation: "delete",
							at: "interactions",
							uid: U.wash,
						},
					],
				},
			]),
		),
	).toHaveProperty("token");
	const after = await readProjectFn();
	expect(Object.hasOwn(after.config.itemById.get(U.forge) ?? {}, "interval")).toBe(false);
	expect(Object.hasOwn(after.config.itemById.get(U.water) ?? {}, "interactions")).toBe(false);
});

it("rejects an unknown entry, invalid entry value or overlapping patch by its address without publication", async () => {
	const { before, beforeToken, client, repository, notifyFn, editFn, readProjectFn } =
		await setupFn();
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const missing = toolErrorFn(
		await editFn([
			{
				itemUid: U.forge,
				edits: [
					{
						operation: "replace",
						at: "counters",
						value: {
							...counter,
							initial: 4,
						},
					},
					{
						operation: "replace",
						at: "conditions",
						value: condition,
					},
				],
			},
		]),
	);
	expect(missing.message).toContain(
		`items[0] (Item ${U.forge}), edits[1] (replace conditions ${U.ready}): Entry ${U.ready} does not exist in conditions.`,
	);
	const invalid = toolErrorFn(
		await editFn([
			{
				itemUid: U.forge,
				edits: [
					{
						operation: "replace",
						at: "counters",
						value: {
							...counter,
							initial: 99,
						},
					},
				],
			},
		]),
	);
	expect(invalid).toMatchObject({
		code: "INVALID_TOOL_INPUT",
		issues: [
			{
				path: [
					"items",
					0,
					"edits",
					0,
					"value",
					"initial",
				],
			},
		],
	});
	expect(invalid.message).toContain(`Item ${U.forge}, edits[0] (replace counters ${U.energy})`);
	const partialOrder = toolErrorFn(
		await editFn([
			{
				itemUid: U.forge,
				edits: [
					{
						operation: "order",
						at: "production.lines",
						uids: [
							U.line,
						],
					},
				],
			},
		]),
	);
	expect(partialOrder.message).toContain("edits[0] (order production.lines): uids must list");
	const overlap = toolErrorFn(
		await editFn([
			{
				itemUid: U.forge,
				patch: {
					production: null,
				},
				edits: [
					{
						operation: "delete",
						at: "production.lines",
						uid: U.line,
					},
				],
			},
		]),
	);
	expect(overlap).toMatchObject({
		code: "INVALID_TOOL_INPUT",
		issues: [
			{
				path: [
					"items",
					0,
					"edits",
					0,
				],
			},
		],
	});
	expect(overlap.message).toContain("patch.production replaces the same field");
	expect(await readProjectFn()).toEqual(before);
	expect(await readMcpProjectTokenFn(client)).toBe(beforeToken);
	expect(writeSpy).not.toHaveBeenCalled();
	expect(notifyFn).not.toHaveBeenCalled();
});
