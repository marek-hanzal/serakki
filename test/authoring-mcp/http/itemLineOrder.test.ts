import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect, Result } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { orderLinesFx } from "~/item-authoring/fx/orderLinesFx";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	createProjectRepository,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("keeps MCP writes on its native repository despite a conflicting callback host, and rejects an overtaken snapshot", async () => {
	const notifyFn = vi.fn();
	const foreignWriteFx = vi.fn(() =>
		Effect.die("A callback host must not redirect native writes."),
	);
	const foreignRepository = {
		...(await createProjectRepository()),
		upsertItemFx: foreignWriteFx,
	};
	const { ownership, port, repository } = await createMcpHarness(
		(effect) =>
			Effect.runPromise(
				effect.pipe(Effect.provideService(ProjectRepository, foreignRepository)),
			),
		notifyFn,
	);
	const config = createJobTestConfig();
	const first = config.items.forge.lines[0]!;
	const second = {
		...first,
		uid: "second",
		default: false,
	};
	const projectId = "line-order";
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: jobTestResources,
			config: {
				...config,
				meta: {
					...config.meta,
					id: projectId,
				},
				items: {
					...config.items,
					forge: {
						...config.items.forge,
						lines: [
							first,
							second,
						],
					},
				},
			},
		}),
	);
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(
		ownership.startLocalFx.pipe(Effect.provideService(ProjectRepository, foreignRepository)),
	);
	const client = await connectMcpClient(port);
	const snapshot = await Effect.runPromise(repository.readProjectFx(projectId));
	if (snapshot === null) throw new Error("Missing test project");
	const response = await client.callTool({
		name: "item_line_order",
		arguments: {
			itemUid: "forge",
			lineUids: [
				second.uid,
				first.uid,
			],
			revision: snapshot.revision,
		},
	});
	expect(response.isError).not.toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(projectId));
	if (saved === null) throw new Error("Missing saved project");
	expect(saved.config.itemById.get("forge")).toEqual({
		...requireConfigItem(snapshot.config, "forge"),
		lines: [
			second,
			first,
		],
	});
	expect(response.content[0]).toMatchObject({
		text: expect.stringContaining(`Revision: ${saved.revision}`),
	});
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(projectId);
	expect(foreignWriteFx).not.toHaveBeenCalled();

	const rejected = await client.callTool({
		name: "item_line_order",
		arguments: {
			itemUid: "forge",
			lineUids: [
				first.uid,
			],
			revision: saved.revision,
		},
	});
	expect(rejected.isError).toBe(true);
	expect(notifyFn).toHaveBeenCalledOnce();
	const stale = await Effect.runPromise(
		orderLinesFx({
			project: snapshot,
			itemUid: "forge",
			lineUids: [
				first.uid,
				second.uid,
			],
			revision: snapshot.revision,
		})
			.pipe(Effect.provideService(ProjectRepository, repository))
			.pipe(Effect.result),
	);
	expect(Result.isFailure(stale)).toBe(true);
	if (Result.isFailure(stale))
		expect(stale.failure).toMatchObject({
			reason: "revision-conflict",
		});
	expect(await Effect.runPromise(repository.readProjectFx(projectId))).toEqual(saved);
});
