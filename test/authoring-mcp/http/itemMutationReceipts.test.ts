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
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("chains every Item/Line write using only committed receipts and canonical generated identities", async () => {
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
		...readLineAuthoringFn(config.items.forge.lines[0]!),
		ui: "simple",
		default: true,
	};
	const callFn = async (name: string, input: Record<string, unknown>, serialized = true) => {
		const response = await client.callTool({
			name,
			arguments: serialized ? jsonToolInputFn(input) : input,
		});
		expect(response.isError, name).not.toBe(true);
		const receipt = ItemMutationReceiptSchema.parse(response.structuredContent);
		const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
		expect(receipt.revision, name).toBe(saved?.revision);
		return receipt;
	};
	let receipt = await callFn("create_item", {
		title: "Receipt fixture",
		ui: "direct",
		lines: [
			line,
		],
	});
	const itemUid = receipt.itemUids[0]!;
	const firstLineUid = receipt.lineUids?.[0];
	if (firstLineUid === undefined) throw new Error("Missing generated Line UID.");
	const created = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(created?.config.itemById.get(itemUid)?.lines[0]?.uid).toBe(firstLineUid);
	expect(created?.config.itemById.get(itemUid)?.lines[0]?.ui).toBe("simple");
	expect(created?.config.itemById.get(itemUid)?.ui).toBe("direct");

	receipt = await callFn("edit_item", {
		revision: receipt.revision,
		itemUid,
		patch: {
			title: "Edited",
			ui: "simple",
		},
	});
	expect(receipt.itemUids).toEqual([
		itemUid,
	]);
	expect(receipt.lineUids).toBeUndefined();
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.config.itemById.get(
			itemUid,
		)?.ui,
	).toBe("simple");
	receipt = await callFn("edit_items", {
		revision: receipt.revision,
		items: [
			{
				itemUid,
				patch: {
					description: "Batch change",
					ui: "direct",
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
	).toBe("direct");
	receipt = await callFn("create_item_line", {
		revision: receipt.revision,
		itemUid,
		line,
	});
	const newDefaultLineUid = receipt.lineUids?.[0];
	if (newDefaultLineUid === undefined) throw new Error("Missing generated Default Line UID.");
	expect(newDefaultLineUid).not.toBe(firstLineUid);
	expect(receipt.lineUids).toEqual([
		newDefaultLineUid,
		firstLineUid,
	]);
	const withDefault = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(
		withDefault?.config.itemById
			.get(itemUid)
			?.lines.find(({ uid }) => uid === newDefaultLineUid)?.default,
	).toBe(true);
	receipt = await callFn("replace_item_line", {
		revision: receipt.revision,
		itemUid,
		lineUid: newDefaultLineUid,
		line: {
			...line,
			ui: "default",
			title: "Replacement",
		},
	});
	expect(receipt.lineUids).toEqual([
		newDefaultLineUid,
	]);
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.config.itemById
			.get(itemUid)
			?.lines.find(({ uid }) => uid === newDefaultLineUid)?.ui,
	).toBe("default");
	receipt = await callFn("edit_item_lines", {
		revision: receipt.revision,
		operations: [
			{
				operation: "replace",
				itemUid,
				lineUid: firstLineUid,
				line: {
					...line,
					default: false,
				},
			},
			{
				operation: "create",
				itemUid,
				line: {
					...line,
					default: false,
				},
			},
		],
	});
	expect(receipt.itemUids).toEqual([
		itemUid,
	]);
	expect(receipt.lineUids?.[0]).toBe(firstLineUid);
	const batchLineUid = receipt.lineUids?.[1];
	if (batchLineUid === undefined) throw new Error("Missing batch-created Line UID.");
	receipt = await callFn(
		"item_line_order",
		{
			revision: receipt.revision,
			itemUid,
			lineUids: [
				batchLineUid,
				newDefaultLineUid,
				firstLineUid,
			],
		},
		false,
	);
	expect(receipt.lineUids).toEqual([
		batchLineUid,
		newDefaultLineUid,
		firstLineUid,
	]);
	receipt = await callFn("delete_item_line", {
		revision: receipt.revision,
		itemUid,
		lineUid: batchLineUid,
	});
	expect(receipt.lineUids).toEqual([
		batchLineUid,
	]);
	receipt = await callFn(
		"rename_item",
		{
			revision: receipt.revision,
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
			revision: receipt.revision,
			itemUid,
			force: false,
		},
		false,
	);
	expect(receipt.itemUids).toEqual([
		itemUid,
	]);
	expect(receipt.revision).toBeGreaterThan(beforeDelete.revision);
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.config.itemById.has(
			itemUid,
		),
	).toBe(false);
	expect(notifyFn).toHaveBeenCalledTimes(10);

	const stale = await client.callTool({
		name: "edit_item",
		arguments: jsonToolInputFn({
			revision: beforeDelete.revision,
			itemUid: "water",
			patch: {
				title: "Must not save",
			},
		}),
	});
	expect(stale.isError).toBe(true);
	expect(stale.structuredContent).toBeUndefined();
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		receipt.revision,
	);
	expect(notifyFn).toHaveBeenCalledTimes(10);
});
