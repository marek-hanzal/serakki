import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { readItemDiagnosticsFn } from "~/game-config-diagnostic/fn/readItemDiagnosticsFn";
import { formatItemDiagnosticsTextFn } from "~/game-config-diagnostic/fn/formatItemDiagnosticsTextFn";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns only the shared text report without mutation, pins pages and refreshes after an accepted Item edit", async () => {
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise);
	const config = createJobTestConfig();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: jobTestResources,
			config: {
				...config,
				items: {
					...config.items,
					forge: {
						...config.items.forge,
						ui: "simple-production",
						trigger: "default-production",
						production: undefined,
						counters: [
							{
								uid: "energy",
								title: "Energy",
								min: {
									base: 0,
									influences: [
										{
											uid: "bad",
											title: "Raise minimum",
											conditionUid: "condition:daytime",
											modifier: {
												type: "adjustment",
												adjust: 11,
											},
										},
									],
								},
								max: {
									base: 10,
								},
								initial: 0,
							},
						],
					},
				},
			},
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const tools = await client.listTools();
	expect(
		tools.tools.find(({ name }) => name === "item_diagnostics")?.annotations?.readOnlyHint,
	).toBe(true);
	const report = readItemDiagnosticsFn({
		config: project.config,
		projectId: project.projectId,
		revision: project.revision,
		itemUid: "forge",
	});
	if (report === undefined) throw new Error("Missing fixture report");
	expect(report.findings).toHaveLength(3);
	for (const page of [
		1,
		2,
		3,
	]) {
		const result = await client.callTool({
			name: "item_diagnostics",
			arguments: {
				itemUid: "forge",
				page,
				limit: 1,
				revision: project.revision,
				snapshotId: report.snapshotId,
			},
		});
		expect(result.isError).not.toBe(true);
		expect(result.structuredContent).toBeUndefined();
		expect(result.content).toEqual([
			{
				type: "text",
				text: formatItemDiagnosticsTextFn(report, {
					page,
					limit: 1,
				}),
			},
		]);
	}
	const beforeEdit = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(beforeEdit?.revision).toBe(project.revision);
	expect(beforeEdit?.config).toEqual(project.config);
	const edit = await client.callTool({
		name: "edit_item",
		arguments: jsonToolInputFn({
			itemUid: "forge",
			token: await readMcpProjectTokenFn(client),
			patch: {
				ui: "production",
				trigger: "open",
				counters: [],
			},
		}),
	});
	expect(edit.isError).not.toBe(true);
	const stale = await client.callTool({
		name: "item_diagnostics",
		arguments: {
			itemUid: "forge",
			revision: project.revision,
			snapshotId: report.snapshotId,
		},
	});
	expect(stale.isError).toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (saved === null) throw new Error("Missing saved project");
	const refreshed = readItemDiagnosticsFn({
		config: saved.config,
		projectId: saved.projectId,
		revision: saved.revision,
		itemUid: "forge",
	});
	if (refreshed === undefined) throw new Error("Missing refreshed report");
	expect(refreshed.findings).toEqual([]);
	const result = await client.callTool({
		name: "item_diagnostics",
		arguments: {
			itemUid: "forge",
		},
	});
	expect(result.content).toEqual([
		{
			type: "text",
			text: formatItemDiagnosticsTextFn(refreshed, {
				page: 1,
				limit: 10,
			}),
		},
	]);
	expect(result.structuredContent).toBeUndefined();
	const wrongSnapshot = await client.callTool({
		name: "item_diagnostics",
		arguments: {
			itemUid: "forge",
			revision: saved.revision,
			snapshotId: report.snapshotId,
		},
	});
	expect(wrongSnapshot.isError).toBe(true);
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		saved.revision,
	);
});
