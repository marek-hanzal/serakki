import { Effect } from "effect";
import { vi } from "vitest";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	createMcpHarness,
	connectMcpClient,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "../support/createMcpHarness";
import { ItemSectionMutationReceiptSchema } from "~/authoring-mcp/schema/ItemSectionMutationReceiptSchema";
import { CounterSchema } from "~/counter/schema/CounterSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

export const counter = CounterSchema.parse({
	uid: "energy",
	title: "Energy",
	initial: 5,
	min: 0,
	max: 10,
});
export const ruleSet = ConditionSchema.shape.root.parse({
	type: "group" as const,
	operator: "and" as const,
	uid: "ready",
	title: "Ready",
	children: [
		{
			type: "time",
			min: 600,
			max: 900,
			not: false,
		},
	],
});
export const condition = ConditionSchema.parse({
	uid: "ready",
	title: "Ready",
	root: {
		type: "group" as const,
		operator: "and" as const,
		uid: "ready",
		title: "Ready",
		children: [
			{
				type: "time",
				min: 600,
				max: 900,
				not: false,
			},
		],
		not: false,
	},
});

export const textFn = (result: { content: unknown }) => {
	if (!Array.isArray(result.content)) throw new Error("Missing content.");
	return result.content
		.map((block) => (typeof block.text === "string" ? block.text : ""))
		.join("\n");
};
export const documentFn = (result: { content: unknown }): unknown => JSON.parse(textFn(result));
export const receiptFn = (result: { structuredContent?: unknown }) =>
	ItemSectionMutationReceiptSchema.parse(result.structuredContent);

export const setupFn = async (interval?: IntervalSchema.Type) => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = createJobTestConfig();
	const production = config.items.forge.production!;
	production.defaultLineUid = production.lines[0].uid;
	config.items.forge.counters = [
		counter,
		{
			...counter,
			uid: "peer",
			title: "Peer",
		},
	];
	config.items.water.counters = [
		{
			...counter,
			title: "Other owner's Energy",
		},
	];

	config.items.water.conditions = [
		...config.items.water.conditions,
		condition,
	];
	config.items.forge.interval = [
		interval ?? {
			uid: "interval",
			intervalMs: 1000,
			lines: [
				{
					uid: "pulse:interval",
					title: "Pulse",
					input: [],
					weight: 7,
				},
			],
		},
	];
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
	const callFn = (operations: readonly unknown[], token = beforeToken, itemUid = "forge") =>
		client.callTool({
			name: "edit_item_sections",
			arguments: jsonToolInputFn({
				itemUid,
				token,
				operations,
			}),
		});
	const readFn = async () => {
		const project = await Effect.runPromise(repository.readProjectFx(before.projectId));
		if (project === null) throw new Error("Missing project.");
		return project;
	};
	return {
		before,
		beforeToken,
		client,
		repository,
		notifyFn,
		callFn,
		readFn,
	};
};
