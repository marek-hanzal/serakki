// long-file: 471 lines; one Board inspection admission and text-mode selection scenario.
import { Effect, Exit, Layer, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { isMatching, P } from "ts-pattern";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import {
	StudioTestUids as U,
	studioTestConfig,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	registerMcpCleanup,
} from "./support/createMcpHarness";

afterEach(async () => {
	await cleanupMcpHarnesses();
	vi.unstubAllGlobals();
});

it("admits optional Board data through HTTP and returns only selected live item sections in text mode", async () => {
	const scope = Effect.runSync(Scope.make());
	registerMcpCleanup(() => Effect.runPromise(Scope.close(scope, Exit.void)));
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provide(
				Layer.mergeAll(
					Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
					Layer.succeed(ApplicationDiagnostics, {
						writeApplicationLogFx: () => Effect.void,
						writeDiagnosticRecordFx: () => Effect.void,
					}),
					Layer.succeed(ProjectResourceUrls, {
						openSessionFx: () =>
							Effect.succeed({
								readUrlFn: () => "test:board",
							}),
					}),
				),
			),
		),
	);
	registerMcpCleanup(() => Effect.runPromise(owner.shutdownFx));
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		start: {
			...studioTestConfig.start,
			initialSpaceUids: [
				U.initial,
				U.second,
			],
		},
		items: {
			...studioTestConfig.items,
			[U.water]: {
				...studioTestConfig.items[U.water],
				interval: Array.from(
					{
						length: 40,
					},
					(_, index) => ({
						uid: 6001 + index,
						intervalMs: 1000,
						type: "sequence",
						outcome: [],
					}),
				),
			},
		},
		spaces: studioTestConfig.spaces.map((space, index) =>
			index === 0
				? {
						...space,
						width: 13,
						height: 13,
						board: Array.from(
							{
								length: 56,
							},
							(_, cell) => ({
								itemUid: U.water,
								x: cell % 13,
								y: Math.floor(cell / 13),
							}),
						),
					}
				: space,
		),
	});
	let dispatches = 0;
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(projectId, commands) =>
			Effect.gen(function* () {
				dispatches += 1;
				const snapshot = yield* repository.readProjectSnapshotFx(projectId);
				if (snapshot === null || snapshot.status !== "changed")
					return yield* Effect.fail(new Error("Missing project"));
				yield* owner.syncFx(snapshot.project);
				return yield* owner.runCommandsFx(snapshot.project, commands);
			}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: [],
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	const client = await connectMcpClient(port);
	const listed = (await client.listTools()).tools.find((tool) => tool.name === "board_command");
	const published = JSON.stringify(listed?.inputSchema);
	expect(published).toContain('"response"');
	expect(listed?.inputSchema).toMatchObject({
		properties: {
			commands: {
				items: {
					oneOf: expect.arrayContaining([
						expect.objectContaining({
							properties: expect.objectContaining({
								type: {
									type: "string",
									const: "board",
								},
							}),
							required: [
								"id",
								"type",
							],
						}),
					]),
				},
			},
		},
	});
	const commands = BoardCommandSchema.parse({
		commands: [
			{
				id: "pause",
				type: "mode",
				data: {
					mode: "manual",
				},
			},
			{
				id: "board",
				type: "board",
			},
		],
	}).commands;
	await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				commands[0],
			],
		},
	});
	const full = await client.callTool({
		name: "board_command",
		arguments: {
			commands,
		},
	});
	expect(full.isError).not.toBe(true);
	expect(full.structuredContent).toMatchObject({
		status: "success",
		steps: [
			{
				type: "mode",
				status: "success",
			},
			{
				type: "board",
				result: {
					text: expect.any(String),
				},
			},
		],
	});
	const text = await client.callTool({
		name: "board_command",
		arguments: {
			commands,
			response: "text",
		},
	});
	expect(text.isError).not.toBe(true);
	expect(text.structuredContent).toBeUndefined();
	expect(text.content).toEqual(full.content);
	expect(Buffer.byteLength(JSON.stringify(text))).toBeLessThan(
		Buffer.byteLength(JSON.stringify(full)),
	);
	const boardWithData = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "board",
					type: "board",
					data: {},
				},
			],
		},
	});
	expect(boardWithData.isError).not.toBe(true);
	const identities = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "instances",
					type: "instances",
				},
				{
					id: "runtime",
					type: "runtime",
				},
			],
		},
	});
	if (
		!isMatching(
			{
				steps: [
					{
						type: "instances",
						result: {
							instances: P.array({
								itemId: P.number,
							}),
						},
					},
					{
						type: "runtime",
						result: {
							spaces: P.array({
								id: P.number,
								ownerId: P.number,
								creatingDef: P.number,
							}),
						},
					},
				],
			},
			identities.structuredContent,
		)
	)
		throw new Error("Expected live identities");
	const spaces = identities.structuredContent.steps[1].result.spaces;
	const home = spaces.find((space) => space.ownerId === 0 && space.creatingDef === U.initial)?.id;
	const second = spaces.find(
		(space) => space.ownerId === 0 && space.creatingDef === U.second,
	)?.id;
	if (home === undefined || second === undefined)
		throw new Error("Missing initialized Board rooms.");
	const itemId = identities.structuredContent.steps[0].result.instances[0]?.itemId;
	if (itemId === undefined) throw new Error("No item");
	const focusedFull = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "inspect",
					type: "runtime",
					data: {
						itemId,
					},
				},
			],
		},
	});
	expect(JSON.stringify(focusedFull)).toContain("remainingMs");
	const selected = await client.callTool({
		name: "board_command",
		arguments: {
			response: "text",
			commands: [
				{
					id: "inspect",
					type: "runtime",
					data: {
						itemId,
						sections: [
							"counters",
							"position",
							"jobs",
						],
					},
				},
			],
		},
	});
	expect(selected.isError).not.toBe(true);
	expect(selected.structuredContent).toBeUndefined();
	const selectedText = JSON.stringify(selected);
	expect(selectedText).toContain("Counters: none.");
	expect(selectedText).toContain("Jobs owned by this item: none.");
	expect(selectedText).toContain("Position:");
	expect(selectedText).not.toMatch(/schedule|remainingMs|inventor/iu);
	const countersOnly = await client.callTool({
		name: "board_command",
		arguments: {
			response: "text",
			commands: [
				{
					id: "counters-only",
					type: "runtime",
					data: {
						itemId,
						sections: [
							"counters",
						],
					},
				},
			],
		},
	});
	expect(countersOnly.isError).not.toBe(true);
	expect(JSON.stringify(countersOnly)).not.toMatch(/Position:|Jobs owned|schedule/iu);
	const missing = await client.callTool({
		name: "board_command",
		arguments: {
			response: "text",
			commands: [
				{
					id: "missing",
					type: "runtime",
					data: {
						itemId: 999991,
						sections: [
							"jobs",
						],
					},
				},
				{
					id: "skipped",
					type: "board",
				},
			],
		},
	});
	expect(missing.isError).toBe(true);
	expect(JSON.stringify(missing)).toContain("does not exist");
	expect(JSON.stringify(missing)).toContain("skipped");
	const beforeInvalid = dispatches;
	const invalid = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "bad",
					type: "runtime",
					data: {
						sections: [
							"jobs",
						],
					},
				},
			],
		},
	});
	expect(invalid.isError).toBe(true);
	const missingRequired = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "bad",
					type: "mode",
				},
			],
		},
	});
	expect(missingRequired.isError).toBe(true);
	expect(dispatches).toBe(beforeInvalid);
	// This boundary proves new SDK command admission and exact runtime Space/identity wiring.
	const transferred = await client.callTool({
		name: "board_command",
		arguments: {
			commands: [
				{
					id: "transfer",
					type: "relocate_item",
					data: {
						itemId,
						targetSpace: second,
						x: 1,
						y: 1,
					},
				},
				{
					id: "selected",
					type: "instances",
					data: {
						itemIds: [
							itemId,
						],
						itemUids: [
							U.water,
							999992,
						],
						space: second,
					},
				},
			],
		},
	});
	expect(transferred.isError, JSON.stringify(transferred)).not.toBe(true);
	expect(transferred.structuredContent).toMatchObject({
		status: "success",
		steps: [
			{
				type: "relocate_item",
				status: "success",
				result: {
					itemId,
					itemUid: U.water,
					previousLocation: {
						space: home,
					},
					location: {
						space: second,
						position: {
							x: 1,
							y: 1,
						},
					},
				},
			},
			{
				type: "instances",
				status: "success",
				result: {
					instances: [
						{
							itemId,
							itemUid: U.water,
							location: {
								space: second,
								position: {
									x: 1,
									y: 1,
								},
							},
						},
					],
					missingItemIds: [],
				},
			},
		],
	});
});
