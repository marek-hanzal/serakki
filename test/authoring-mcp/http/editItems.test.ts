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
	const localLogic = {
		ruleSets: [
			...config.items.forge.ruleSets,
			{
				uid: "local-ready",
				title: "Local ready",
				rules: [
					{
						type: "constant",
						value: true,
						not: false,
						hintTrue: "Ready.",
					},
				],
			},
		],
		conditions: [
			...config.items.forge.conditions,
			{
				uid: "local-ready",
				title: "Local ready",
				ruleSets: [
					{
						ruleSetUid: "local-ready",
						not: false,
					},
				],
			},
		],
		influences: [
			{
				uid: "local-speed",
				title: "Local speed",
				conditionUid: "local-ready",
				modifier: {
					type: "duration-multiplier",
					multiplier: 0.5,
				},
			},
		],
	};
	const lines = config.items.forge.lines.map((line) => ({
		...line,
		enable: "local-ready",
	}));
	const originalProduction = config.items.forge.production;
	if (originalProduction === undefined) throw new Error("Missing Production fixture.");
	const production = {
		...originalProduction,
		lines: originalProduction.lines.map((line) => ({
			...line,
			influences: [
				"local-speed",
			],
		})),
	};
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const response = await callFn([
		{
			itemUid: "water",
			patch: {
				title: "Changed water",
				description: null,
				...localLogic,
				lines,
				production,
			},
		},
		{
			itemUid: "forge",
			patch: {
				lines: [],
				production: null,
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
		...localLogic,
		lines,
		production,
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
