import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { ItemMutationReceiptSchema } from "~/authoring-mcp/schema/ItemMutationReceiptSchema";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import { readLineAuthoringFn } from "./support/readLineAuthoringFn";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("chains Item writes using only committed receipts and canonical generated identities", async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = createJobTestConfig();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: jobTestResources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const line = {
		...readLineAuthoringFn(config.items.forge.production!.lines[0]),
	};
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
	let receipt = await callFn("create_item", {
		token: await readMcpProjectTokenFn(client),
		...timeConditions,
		conditions: config.items.forge.conditions,
		title: "Receipt fixture",
		ui: "simple-production",
		trigger: "default-production",
		production: {
			maxQueueSize: 1,
			lines: [
				{
					...line,
					uid: "receipt:production",
					runtimeMs: {
						base: 0,
					},
					ui: "simple",
				},
			],
		},
	});
	const itemUid = receipt.itemUids[0]!;
	const firstLineUid = receipt.lineUids?.[0];
	expect(firstLineUid).toBe("receipt:production");
	if (firstLineUid === undefined) throw new Error("Missing generated Line UID.");
	const created = await Effect.runPromise(repository.readProjectFx(project.projectId));
	const createdProduction = created?.config.itemById.get(itemUid)?.production;
	if (createdProduction === undefined) throw new Error("Missing created Production.");
	expect(created?.config.itemById.get(itemUid)?.production?.lines[0]?.uid).toBe(firstLineUid);
	expect(created?.config.itemById.get(itemUid)?.production?.lines[0]?.ui).toBe("simple");
	expect(created?.config.itemById.get(itemUid)?.ui).toBe("simple-production");

	receipt = await callFn("edit_item", {
		token: receipt.token,
		itemUid,
		patch: {
			title: "Edited",
			ui: "reaction",
			production: {
				...createdProduction,
				defaultLineUid: firstLineUid,
			},
		},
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
		ui: "reaction",
		production: {
			defaultLineUid: firstLineUid,
		},
	});
	receipt = await callFn("edit_items", {
		token: receipt.token,
		items: [
			{
				itemUid,
				patch: {
					description: "Batch change",
					ui: "simple-production",
					trigger: "default-production",
				},
			},
			{
				itemUid: "water",
				patch: {
					description: "Other batch change",
				},
			},
		],
	});
	expect(receipt.itemUids).toEqual([
		itemUid,
		"water",
	]);

	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.config.itemById.get(
			itemUid,
		)?.ui,
	).toBe("simple-production");
	receipt = await callFn(
		"rename_item",
		{
			token: receipt.token,
			itemUid,
			title: "Renamed",
		},
		false,
	);
	expect(receipt.itemUids).toEqual([
		itemUid,
	]);
	const beforeDelete = receipt;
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
	expect(receipt.token).not.toBe(beforeDelete.token);
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.config.itemById.has(
			itemUid,
		),
	).toBe(false);
	expect(notifyFn).toHaveBeenCalledTimes(5);

	const stale = await client.callTool({
		name: "edit_item",
		arguments: jsonToolInputFn({
			token: beforeDelete.token,
			itemUid: "water",
			patch: {
				title: "Must not save",
			},
		}),
	});
	expect(stale.isError).toBe(true);
	expect(stale.structuredContent).toEqual({
		code: "STALE_PROJECT_SNAPSHOT",
	});
	expect(await readMcpProjectTokenFn(client)).toBe(receipt.token);
	expect(notifyFn).toHaveBeenCalledTimes(5);
});
