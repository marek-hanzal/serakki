import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

const setupFn = async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = createJobTestConfig();
	const before = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: jobTestResources,
		}),
	);
	ownership.setProjectContextFn(before.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const callFn = (items: readonly unknown[], revision = before.revision) =>
		client.callTool({
			name: "edit_items",
			arguments: jsonToolInputFn({
				revision,
				items,
			}),
		});
	const readFn = () => Effect.runPromise(repository.readProjectFx(before.projectId));
	return {
		before,
		config,
		repository,
		notifyFn,
		callFn,
		readFn,
	};
};

it("transfers a Line between Items against the final candidate with one commit, revision and invalidation", async () => {
	const { before, config, repository, notifyFn, callFn, readFn } = await setupFn();
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const response = await callFn([
		{
			itemUid: "water",
			patch: {
				title: "Changed water",
				description: null,
				lines: config.items.forge.lines,
			},
		},
		{
			itemUid: "forge",
			patch: {
				lines: [],
			},
		},
	]);
	expect(response.isError).not.toBe(true);
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(writeSpy.mock.calls[0]?.[0].expectedRevision).toBe(before.revision);
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(before.projectId);
	const after = await readFn();
	expect(after?.revision).toBeGreaterThan(before.revision);
	expect(after?.config.itemById.get("forge")?.lines).toEqual([]);
	expect(after?.config.itemById.get("water")).toEqual({
		...before.config.itemById.get("water"),
		title: "Changed water",
		description: undefined,
		lines: config.items.forge.lines,
	});
	expect(after?.config.itemById.get("tool")).toEqual(before.config.itemById.get("tool"));
	expect(response.content[0]).toMatchObject({
		text: expect.stringContaining(`Revision: ${after?.revision}`),
	});
	expect(
		(
			await callFn([
				{
					itemUid: "tool",
					patch: {
						title: "Stale",
					},
				},
			])
		).isError,
	).toBe(true);
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledOnce();
	expect(await readFn()).toEqual(after);
});

it("rejects the whole batch when the second target, final semantics or resource reference is invalid", async () => {
	const { before, config, repository, notifyFn, callFn, readFn } = await setupFn();
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const first = {
		itemUid: "tool",
		patch: {
			title: "Must not save",
		},
	};
	for (const second of [
		{
			itemUid: "missing",
			patch: {
				title: "Missing",
			},
		},
		{
			itemUid: "tool",
			patch: {
				description: null,
			},
		},
		{
			itemUid: "water",
			patch: {
				artwork: {
					scale: 1,
					default: [
						"missing-artwork",
					],
				},
			},
		},
		{
			itemUid: "water",
			patch: {
				lines: config.items.forge.lines,
			},
		},
		{
			itemUid: "forge",
			patch: {
				lines: [
					{
						...config.items.forge.lines[0],
						trigger: "clock-interval",
						default: true,
					},
				],
			},
		},
	]) {
		const response = await callFn([
			first,
			second,
		]);
		expect(response.isError, JSON.stringify(second)).toBe(true);
		expect(response.structuredContent).toBeUndefined();
		expect(await readFn()).toEqual(before);
	}
	// Resource admission belongs to the repository, but still precedes all file writes.
	expect(notifyFn).not.toHaveBeenCalled();
	expect(writeSpy).toHaveBeenCalledOnce();
});

it("rejects a batch overtaken by a concurrent save at repository admission", async () => {
	const { before, repository, notifyFn, callFn, readFn } = await setupFn();
	const tool = before.config.itemById.get("tool");
	if (tool === undefined) throw new Error("Missing fixture Item.");
	vi.spyOn(repository, "readProjectFx").mockImplementationOnce(() =>
		Effect.gen(function* () {
			yield* repository.upsertItemFx({
				projectId: before.projectId,
				expectedRevision: before.revision,
				item: {
					...tool,
					title: "Concurrent",
				},
			});
			return before;
		}),
	);
	const response = await callFn([
		{
			itemUid: "water",
			patch: {
				title: "Must not save",
			},
		},
		{
			itemUid: "tool",
			patch: {
				title: "Must not overwrite",
			},
		},
	]);
	expect(response.isError).toBe(true);
	expect(response.structuredContent).toBeUndefined();
	expect(notifyFn).not.toHaveBeenCalled();
	const after = await readFn();
	expect(after?.config.itemById.get("tool")?.title).toBe("Concurrent");
	expect(after?.config.itemById.get("water")).toEqual(before.config.itemById.get("water"));
});
