import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { ItemMutationReceiptSchema } from "~studio/authoring-mcp/schema/ItemMutationReceiptSchema";
import {
	JobTestUids as U,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("chains Item writes using only committed receipts and canonical generated identities", async () => {
	const notifyFn = vi.fn();
	const config = createJobTestConfig();
	const { client, project, repository, token } = await createMcpHarness({
		notifyProjectChangedFn: notifyFn,
		project: {
			config,
			resources: jobTestResources,
		},
	});
	const callFn = async (name: string, input: Record<string, unknown>, serialized = true) => {
		const response = await client.callTool({
			name,
			arguments: serialized ? jsonToolInputFn(input) : input,
		});
		expect(response.isError, name).not.toBe(true);
		const receipt = ItemMutationReceiptSchema.parse(response.structuredContent);
		expect(receipt.token, name).not.toBe(input.token);
		return receipt;
	};
	const toolCondition = config.items[U.forge].conditions.find(
		({ uid }) => uid === U.toolCondition,
	);
	if (toolCondition === undefined) throw new Error("Missing Tool Condition fixture.");
	let receipt = await callFn("create_item", {
		token,
		conditions: [
			...timeConditions({
				daytime: 6001,
				daytimeRuleSet: 6002,
				nighttime: 6003,
				nighttimeRuleSet: 6004,
			}).conditions,
			{
				...toolCondition,
				uid: 6005,
			},
		],
		title: "Receipt fixture",
		ui: "action",
		trigger: "action",
		production: {
			lines: [
				{
					...config.items[U.forge].production!.lines[0],
					uid: 6101,
					runWhile: 6005,
					runtimeMs: 0,
					ui: "simple",
				},
			],
		},
	});
	const itemUid = receipt.itemUids[0]!;
	const firstLineUid = receipt.lineUids?.[0];
	expect(firstLineUid).toBe(6101);
	if (firstLineUid === undefined) throw new Error("Missing generated Line UID.");
	const created = await Effect.runPromise(repository.readProjectFx(project.projectId));
	const createdProduction = created?.config.itemById.get(itemUid)?.production;
	if (createdProduction === undefined) throw new Error("Missing created Production.");
	expect(created?.config.itemById.get(itemUid)?.production?.lines[0]?.uid).toBe(firstLineUid);

	receipt = await callFn("edit_items", {
		token: receipt.token,
		items: [
			{
				itemUid,
				patch: {
					title: "Edited",
					ui: "detail",
					production: {
						...createdProduction,
					},
				},
			},
		],
	});
	expect(receipt.itemUids).toEqual([
		itemUid,
	]);
	expect(receipt.lineUids).toBeUndefined();
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.config.itemById.get(
			itemUid,
		),
	).toMatchObject({
		production: createdProduction,
	});
	receipt = await callFn("edit_items", {
		token: receipt.token,
		items: [
			{
				itemUid,
				patch: {
					description: "Batch change",
					ui: "action",
					trigger: "action",
				},
			},
			{
				itemUid: U.water,
				patch: {
					description: "Other batch change",
				},
			},
		],
	});
	expect(receipt.itemUids).toEqual([
		itemUid,
		U.water,
	]);

	receipt = await callFn(
		"delete_item",
		{
			token: receipt.token,
			itemUid,
			force: false,
		},
		false,
	);
	expect(receipt.itemUids).toEqual([
		itemUid,
	]);
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.config.itemById.has(
			itemUid,
		),
	).toBe(false);
	expect(notifyFn).toHaveBeenCalledTimes(4);
});
