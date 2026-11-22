// long-file: 413 lines; one edit_item_sections owner: accepted batches and rejected batches without publication share one seeded Item fixture.
import { afterEach, expect, it, vi } from "vitest";
import { cleanupMcpHarnesses, readMcpProjectTokenFn } from "./support/createMcpHarness";
import { toolErrorFn } from "./support/toolText";
import {
	ItemSectionTestUids as U,
	setupFn,
	counter,
	condition,
	documentFn,
	receiptFn,
	textFn,
} from "./itemSections.test/fixture";

afterEach(cleanupMcpHarnesses);

it("edits initial Counter equipment and order without losing catalogue names or peers", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const original = before.config.itemById.get(U.forge);
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const replacement = {
		...counter,
		initial: 4,
		max: undefined,
	};
	const created = {
		...counter,
		uid: U.newCounter,
	};
	const response = await callFn([
		{
			operation: "replace",
			section: "counters",
			value: replacement,
		},
		{
			operation: "create",
			section: "counters",
			value: created,
		},
		{
			operation: "order",
			section: "counters",
			uids: [
				U.newCounter,
				U.peer,
				U.energy,
			],
		},
	]);
	expect(response.isError, textFn(response)).not.toBe(true);
	const receipt = receiptFn(response);
	expect(receipt.itemUids).toEqual([
		U.forge,
	]);
	expect(receipt.changes.map(({ uids }) => uids)).toEqual([
		[
			U.energy,
		],
		[
			U.newCounter,
		],
		[
			U.newCounter,
			U.peer,
			U.energy,
		],
	]);
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(before.projectId);
	const after = await readFn();
	expect(receipt.token).not.toBe(beforeToken);
	expect(after.revision).toBeGreaterThan(before.revision);
	expect(after.config.itemById.get(U.forge)).toEqual({
		...original,
		counters: [
			created,
			original?.counters?.[1],
			replacement,
		],
	});
	expect(after.config.counters).toEqual(before.config.counters);
	expect(after.config.itemById.get(U.water)).toEqual(before.config.itemById.get(U.water));
	expect(after.config.itemById.get(U.tool)).toEqual(before.config.itemById.get(U.tool));
	const index = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: U.forge,
			section: "counters",
			view: "index",
		},
	});
	expect(index.isError, textFn(index)).not.toBe(true);
	expect(documentFn(index)).toEqual({
		itemUid: U.forge,
		section: "counters",
		view: "index",
		token: receipt.token,
		value: [
			{
				uid: U.newCounter,
				title: "Additional energy",
			},
			{
				uid: U.peer,
				title: "Peer",
			},
			{
				uid: U.energy,
				title: "Energy",
			},
		],
	});
});

it("admits forward local references and removes bindings plus definitions in one final-candidate commit", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const original = before.config.itemById.get(U.forge);
	const production = original?.production?.lines[0];
	const pulse = original?.interval?.[0];
	if (production === undefined || pulse === undefined) throw new Error("Missing fixture Lines.");
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const response = await callFn([
		{
			operation: "replace",
			section: "production.lines",
			value: {
				...production,
				runWhile: U.ready,
				runtimeMs: 2500,
			},
		},
		{
			operation: "create",
			section: "conditions",
			value: condition,
		},
		{
			operation: "replace",
			section: "interval",
			value: {
				...pulse,
				uid: U.interval,
				intervalMs: 2000,
			},
		},
		{
			operation: "create",
			section: "interval",
			value: {
				...pulse,
				uid: U.phase,
				intervalMs: 4000,
			},
		},
	]);
	expect(response.isError, textFn(response)).not.toBe(true);
	const receipt = receiptFn(response);
	const after = await readFn();
	expect(after.revision).toBeGreaterThan(before.revision);
	expect(receipt.token).not.toBe(beforeToken);
	expect(after.config.itemById.get(U.forge)).toMatchObject({
		production: {
			lines: [
				{
					...production,
					runWhile: U.ready,
					runtimeMs: 2500,
				},
			],
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 2000,
				type: "sequence",
				outcome: [],
			},
			{
				uid: U.phase,
				intervalMs: 4000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	expect(after.config.itemById.get(U.water)).toEqual(before.config.itemById.get(U.water));
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledOnce();
	const definition = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: U.forge,
			section: "production.lines",
			uid: production.uid,
		},
	});
	expect(documentFn(definition)).toEqual({
		itemUid: U.forge,
		token: receipt.token,
		section: "production.lines",
		uid: production.uid,
		value: {
			...production,
			runWhile: U.ready,
			runtimeMs: 2500,
		},
	});
	const removal = await callFn(
		[
			{
				operation: "delete",
				section: "conditions",
				uid: U.ready,
			},
			{
				operation: "replace",
				section: "production.lines",
				value: production,
			},
			{
				operation: "replace",
				section: "interval",
				value: {
					uid: U.interval,
					intervalMs: 2000,
					type: "sequence",
					outcome: [],
				},
			},
			{
				operation: "delete",
				section: "interval",
				uid: U.phase,
			},
		],
		receipt.token,
	);
	expect(removal.isError).not.toBe(true);
	const removed = await readFn();
	expect(removed.config.itemById.get(U.forge)).toEqual({
		...original,
		production: {
			...original?.production,
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 2000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	expect(writeSpy).toHaveBeenCalledTimes(2);
	expect(notifyFn).toHaveBeenCalledTimes(2);
	expect(
		(
			await callFn([
				{
					operation: "delete",
					section: "counters",
					uid: U.energy,
				},
			])
		).isError,
	).toBe(true);
	expect(await readFn()).toEqual(removed);
	expect(writeSpy).toHaveBeenCalledTimes(2);

	const deleteDefault = await callFn(
		[
			{
				operation: "delete",
				section: "production.lines",
				uid: production.uid,
			},
		],
		receiptFn(removal).token,
	);
	expect(deleteDefault.isError, textFn(deleteDefault)).not.toBe(true);
	const withoutProductionRecipe = await readFn();
	expect(withoutProductionRecipe.revision).toBeGreaterThan(removed.revision);
	expect(withoutProductionRecipe.config.itemById.get(U.forge)?.production).toStrictEqual({
		lines: [],
	});
	expect(writeSpy).toHaveBeenCalledTimes(3);
});

it("rejects invalid final references, capability violations, bounds, identity and ordering without partial publication", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const invalidBatches = [
		[
			{
				operation: "replace",
				section: "production.lines",
				value: {
					...before.config.itemById.get(U.forge)?.production?.lines[0],
					available: U.waterReady,
				},
			},
		], // Exists only on water.
		[
			{
				operation: "replace",
				section: "production.lines",
				value: {
					...before.config.itemById.get(U.forge)?.production?.lines[0],
					available: 1001,
				},
			},
			{
				operation: "delete",
				section: "conditions",
				uid: 1001,
			},
		],
		[
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					uid: 999993,
				},
			},
		],
		[
			{
				operation: "create",
				section: "counters",
				value: counter,
			},
		],
		[
			{
				operation: "order",
				section: "counters",
				uids: [
					U.energy,
					U.energy,
				],
			},
		],
		[
			{
				operation: "order",
				section: "counters",
				uids: [
					U.energy,
				],
			},
		],
	];
	for (const operations of invalidBatches) {
		const response = await callFn([
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					max: 11,
				},
			},
			...operations,
		]);
		const error = toolErrorFn(response);
		expect(JSON.parse(textFn(response))).not.toHaveProperty("token");
		expect(error.message).toContain(String(U.forge));
		expect(await readFn()).toEqual(before);
	}
	const invalidCounter = await callFn([
		{
			operation: "replace",
			section: "counters",
			value: {
				...counter,
				initial: 99,
			},
		},
	]);
	const invalidCounterError = toolErrorFn(invalidCounter);
	expect(invalidCounterError.message).toContain(`counters ${U.energy}`);
	expect(invalidCounterError.message).toContain("initial");
	expect(invalidCounterError).toMatchObject({
		code: "INVALID_TOOL_INPUT",
		issues: [
			expect.objectContaining({
				path: [
					"operations",
					0,
					"value",
					"initial",
				],
			}),
		],
		omittedIssues: 0,
	});
	expect(await readMcpProjectTokenFn(client)).toBe(beforeToken);
	const missing = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: U.forge,
			section: "conditions",
			uid: U.ready,
		},
	});
	expect(missing.isError).toBe(true);
	expect(textFn(missing)).toContain(`${U.forge}, conditions ${U.ready}`);
	expect(writeSpy).not.toHaveBeenCalled();
	expect(notifyFn).not.toHaveBeenCalled();
});
