import { Effect } from "effect";
import { vi } from "vitest";
import {
	JobTestUids,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import {
	createMcpHarness,
	connectMcpClient,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "../support/createMcpHarness";
import { ItemSectionMutationReceiptSchema } from "~studio/authoring-mcp/schema/ItemSectionMutationReceiptSchema";
import { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";

export const ItemSectionTestUids = {
	...JobTestUids,
	energy: 6001,
	newCounter: 6002,
	peer: 6003,
	ready: 6004,
	readyRoot: 6005,
	waterReady: 6006,
	waterReadyRoot: 6007,
	interval: 6008,
	phase: 6009,
} as const;
const U = ItemSectionTestUids;

export const counter = InitialCounterSchema.parse({
	uid: U.energy,
	initial: 5,
	min: 0,
	max: 10,
});
export const ruleSet = ConditionSchema.shape.root.parse({
	type: "group" as const,
	operator: "and" as const,
	uid: U.readyRoot,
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
	uid: U.ready,
	title: "Ready",
	root: {
		type: "group" as const,
		operator: "and" as const,
		uid: U.readyRoot,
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
	if (ruleSet.type !== "group") throw new Error("Expected the Condition group fixture.");
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = createJobTestConfig();
	config.counters = [
		{
			uid: U.newCounter,
			title: "Additional energy",
		},
		{
			uid: U.energy,
			title: "Energy",
		},
		{
			uid: U.peer,
			title: "Peer",
		},
	];
	config.items[U.forge].counters = [
		counter,
		{
			...counter,
			uid: U.peer,
		},
	];
	config.items[U.water].counters = [
		{
			...counter,
		},
	];

	config.items[U.water].conditions = [
		...config.items[U.water].conditions,
		{
			...condition,
			uid: U.waterReady,
			root: {
				...ruleSet,
				uid: U.waterReadyRoot,
			},
		},
	];
	config.items[U.forge].interval = [
		interval ?? {
			uid: U.interval,
			intervalMs: 1000,
			type: "sequence",
			outcome: [],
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
	const callFn = (
		operations: readonly unknown[],
		token = beforeToken,
		itemUid: number = U.forge,
	) =>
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
