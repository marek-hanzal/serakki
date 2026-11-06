import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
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

it("continues the shared text report on one snapshot and refreshes after an accepted Item edit", async () => {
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
	let request: Parameters<typeof client.callTool>[0] = {
		name: "item_diagnostics",
		arguments: {
			itemUid: "forge",
			limit: 1,
		},
	};
	for (const page of [
		1,
		2,
		3,
	]) {
		const result = await client.callTool(request);
		expect(result.isError).not.toBe(true);
		const reportText = formatItemDiagnosticsTextFn(
			report,
			{
				page,
				limit: 1,
			},
			"segments",
		);
		if (page === 3) {
			expect(result.structuredContent).toBeUndefined();
			expect(result.content).toEqual([
				{
					type: "text",
					text: reportText,
				},
			]);
			break;
		}
		const structured = result.structuredContent;
		if (
			!isMatching(
				{
					continue: {
						name: "item_diagnostics",
						arguments: P.record(P.string, P.unknown),
					},
				},
				structured,
			)
		)
			throw new Error("Missing structured Diagnostics continuation.");
		const continuation = structured.continue;
		expect(continuation.arguments).toEqual({
			itemUid: "forge",
			revision: project.revision,
			snapshotId: report.snapshotId,
			page: page + 1,
			limit: 1,
		});
		expect(result.content).toEqual([
			{
				type: "text",
				text: `${reportText}\nContinue: item_diagnostics(${JSON.stringify(continuation.arguments)})\n`,
			},
		]);
		request = continuation;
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
	for (const staleRequest of [
		request,
		{
			...request,
			arguments: {
				...request.arguments,
				revision: saved.revision,
			},
		},
	]) {
		const stale = await client.callTool(staleRequest);
		expect(stale.isError).toBe(true);
		if (
			!isMatching(
				{
					code: "STALE_PROJECT_SNAPSHOT",
					restart: {
						name: "item_diagnostics",
						arguments: P.record(P.string, P.unknown),
					},
				},
				stale.structuredContent,
			)
		)
			throw new Error("Missing structured Diagnostics restart.");
		const { restart } = stale.structuredContent;
		expect(restart.arguments).toEqual({
			itemUid: "forge",
			page: 1,
			limit: 1,
		});
		expect(stale.content).toEqual([
			{
				type: "text",
				text: expect.stringContaining(
					`\nRestart: item_diagnostics(${JSON.stringify(restart.arguments)})`,
				),
			},
		]);
		const result = await client.callTool(restart);
		expect(result.isError).not.toBe(true);
		expect(result.content).toEqual([
			{
				type: "text",
				text: formatItemDiagnosticsTextFn(
					refreshed,
					{
						page: 1,
						limit: 1,
					},
					"segments",
				),
			},
		]);
		expect(result.structuredContent).toBeUndefined();
	}
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		saved.revision,
	);
});
