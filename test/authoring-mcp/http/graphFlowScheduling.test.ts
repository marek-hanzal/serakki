import { Effect } from "effect";
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { afterEach, expect, it } from "vitest";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
} from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("shows the matching authored scheduler and hydratable reference on triggered flow steps", async () => {
	const harness = await createMcpHarness();
	const config = configFn({
		owner: itemFn("owner", {
			interval: {
				intervalMs: 1_125,
			},
			lifetime: {
				durationMs: 12_345,
				enable: false,
				rules: [],
			},
			units: {
				amount: 3,
			},
			lines: [
				lineFn("manual", {
					outcome: outputFn("manualResult"),
				}),
				lineFn("interval", {
					trigger: "clock-interval",
					outcome: outputFn("intervalResult"),
				}),
				lineFn("expired", {
					trigger: "item-termination",
					terminationCause: "expired",
					outcome: outputFn("expiredResult"),
				}),
				lineFn("depleted", {
					trigger: "item-termination",
					terminationCause: "depleted",
					outcome: outputFn("depletedResult"),
				}),
			],
		}),
		manualResult: itemFn("manualResult"),
		intervalResult: itemFn("intervalResult"),
		expiredResult: itemFn("expiredResult"),
		depletedResult: itemFn("depletedResult"),
	});
	await Effect.runPromise(
		harness.repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: [
				{
					uid: "art",
					type: "artwork",
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	harness.ownership.setProjectContextFn(config.meta.id);
	await Effect.runPromise(harness.ownership.startLocalFx);
	const client = await connectMcpClient(harness.port);
	const flowFn = async (from: string, to: string) =>
		graphTextFn(
			await client.callTool({
				name: "graph_flow",
				arguments: {
					from: `item:${from}`,
					to: `item:${to}`,
				},
			}),
		);
	const manual = await flowFn("owner", "manualResult");
	expect(manual.text).not.toContain("Scheduling:");
	const interval = await flowFn("owner", "intervalResult");
	expect(interval.text).toMatch(/Scheduling: Interval; intervalSeconds=1\.125; operationId=\S+/);
	expect(interval.text).not.toMatch(/Scheduling: Interval;[^\n]*enable=/);
	const expired = await flowFn("owner", "expiredResult");
	expect(expired.text).toMatch(
		/Scheduling: Lifetime; durationSeconds=12\.345; enable=false; operationId=\S+/,
	);
	const depleted = await flowFn("owner", "depletedResult");
	expect(depleted.text).toMatch(/Scheduling: Units depletion; initialUnits=3; operationId=\S+/);
	expect(depleted.text).not.toContain("durationSeconds=");
	const schedulerRefs = [
		interval,
		expired,
		depleted,
	].map((flow) => flow.text.match(/Scheduling: [^\n]*operationId=(\S+)/)?.[1]);
	expect(schedulerRefs.every(Boolean)).toBe(true);
	expect(new Set(schedulerRefs).size).toBe(3);
	const hydrated = toolJsonFn<{
		operations: {
			id: string;
			kind: string;
			data: Record<string, unknown>;
		}[];
	}>(
		await client.callTool({
			name: "graph_operations_json",
			arguments: {
				operationIds: schedulerRefs,
				revision: expired.revision,
				snapshotId: expired.snapshotId,
			},
		}),
	);
	expect(hydrated.operations).toMatchObject([
		{
			id: schedulerRefs[0],
			kind: "interval",
			data: {
				intervalMs: 1_125,
			},
		},
		{
			id: schedulerRefs[1],
			kind: "lifetime",
			data: {
				durationMs: 12_345,
				enable: false,
			},
		},
		{
			id: schedulerRefs[2],
			kind: "depletion",
			data: {
				amount: 3,
			},
		},
	]);
	await Effect.runPromise(
		harness.repository.upsertItemFx({
			projectId: config.meta.id,
			expectedRevision: expired.revision,
			item: {
				...config.items.owner!,
				title: "Changed owner",
			},
		}),
	);
	const stale = await client.callTool({
		name: "graph_operations_json",
		arguments: {
			operationIds: schedulerRefs,
			revision: expired.revision,
			snapshotId: expired.snapshotId,
		},
	});
	expect(stale.isError).toBe(true);
});
