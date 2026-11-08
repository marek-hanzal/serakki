import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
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
	const beforeToken = await readMcpProjectTokenFn(client);
	const callFn = (items: readonly unknown[], token = beforeToken) =>
		client.callTool({
			name: "edit_items",
			arguments: jsonToolInputFn({
				token,
				items,
			}),
		});
	const readFn = () => Effect.runPromise(repository.readProjectFx(before.projectId));
	return {
		before,
		client,
		config,
		repository,
		notifyFn,
		callFn,
		readFn,
	};
};

it("transfers a Line between Items against the final candidate with one commit, token and invalidation", async () => {
	const { before, client, config, repository, notifyFn, callFn, readFn } = await setupFn();
	const localLogic = {
		conditions: [
			...config.items.forge.conditions,
			{
				uid: "local-ready",
				title: "Local ready",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "local-ready",
					title: "Local ready",
					children: [
						{
							type: "time",
							min: 600,
							max: 900,
							not: false,
							hint: "Ready.",
						},
					],
					not: false,
				},
			},
		],
	};
	const originalProduction = config.items.forge.production;
	if (originalProduction === undefined) throw new Error("Missing Production fixture.");
	const production = {
		...originalProduction,
		lines: originalProduction.lines.map((line) => ({
			...line,
			available: "local-ready",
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
				production,
			},
		},
		{
			itemUid: "forge",
			patch: {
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
	expect(after?.config.itemById.get("forge")?.production).toBeUndefined();
	expect(after?.config.itemById.get("water")).toEqual({
		...before.config.itemById.get("water"),
		title: "Changed water",
		description: undefined,
		...localLogic,
		production,
	});
	expect(after?.config.itemById.get("tool")).toEqual(before.config.itemById.get("tool"));
	expect(response.structuredContent).toMatchObject({
		token: await readMcpProjectTokenFn(client),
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
	expect(await readFn()).toEqual(after);
});

it("rejects a batch whose read was overtaken by a repository save", async () => {
	const { before, repository, notifyFn, callFn, readFn } = await setupFn();
	const tool = before.config.itemById.get("tool");
	if (tool === undefined) throw new Error("Missing fixture Item.");
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: before.projectId,
			expectedRevision: before.revision,
			item: {
				...tool,
				title: "Concurrent",
			},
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
	expect(response.structuredContent).toEqual({
		code: "STALE_PROJECT_SNAPSHOT",
	});
	expect(notifyFn).not.toHaveBeenCalled();
	const after = await readFn();
	expect(after?.config.itemById.get("tool")?.title).toBe("Concurrent");
	expect(after?.config.itemById.get("water")).toEqual(before.config.itemById.get("water"));
});

it("rejects a Move hidden in a participant's weighted roll before publishing any batch change", async () => {
	const { before, notifyFn, callFn, readFn } = await setupFn();
	const response = await callFn([
		{
			itemUid: "tool",
			patch: {
				title: "Must not save",
			},
		},
		{
			itemUid: "water",
			patch: {
				interactions: [
					{
						uid: "contact",
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "move",
												},
											],
										},
									],
								},
							],
						},
					},
				],
			},
		},
	]);
	expect(response.isError).toBe(true);
	expect(await readFn()).toEqual(before);
	expect(notifyFn).not.toHaveBeenCalled();
});
