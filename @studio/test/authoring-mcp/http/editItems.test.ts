import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	JobTestUids as U,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";
import { toolJsonFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

it("transfers a Line between Items against the final candidate with one commit, token and invalidation", async () => {
	const notifyFn = vi.fn();
	const config = createJobTestConfig();
	const {
		client,
		project: before,
		repository,
		token,
	} = await createMcpHarness({
		notifyProjectChangedFn: notifyFn,
		project: {
			config,
			resources: jobTestResources,
		},
	});
	const localLogic = {
		conditions: [
			...config.items[U.forge].conditions,
			{
				uid: 6001,
				title: "Local ready",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: 6002,
					title: "Local ready",
					children: [
						{
							type: "time",
							min: 36_000_000,
							max: 54_000_000,
							not: false,
							hint: "Ready.",
						},
					],
					not: false,
				},
			},
		],
	};
	const originalProduction = config.items[U.forge].production;
	if (originalProduction === undefined) throw new Error("Missing Production fixture.");
	const production = {
		...originalProduction,
		lines: originalProduction.lines.map((line) => ({
			...line,
			available: 6001,
		})),
	};
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const response = await client.callTool({
		name: "edit_items",
		arguments: jsonToolInputFn({
			token,
			items: [
				{
					itemUid: U.water,
					patch: {
						title: "Changed water",
						description: null,
						...localLogic,
						production,
					},
				},
				{
					itemUid: U.forge,
					patch: {
						production: null,
						conditions: [],
					},
				},
			],
		}),
	});
	expect(response.isError).not.toBe(true);
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(writeSpy.mock.calls[0]?.[0].expectedRevision).toBe(before.revision);
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(before.projectId);
	const after = await Effect.runPromise(repository.readProjectFx(before.projectId));
	expect(after?.revision).toBeGreaterThan(before.revision);
	expect(after?.config.itemById.get(U.forge)?.production).toBeUndefined();
	expect(after?.config.itemById.get(U.forge)?.conditions).toEqual([]);
	expect(after?.config.itemById.get(U.water)).toEqual({
		...before.config.itemById.get(U.water),
		title: "Changed water",
		description: undefined,
		...localLogic,
		production,
	});
	expect(after?.config.itemById.get(U.tool)).toEqual(before.config.itemById.get(U.tool));
	expect(toolJsonFn(response)).toMatchObject({
		token: await readMcpProjectTokenFn(client),
	});
});
