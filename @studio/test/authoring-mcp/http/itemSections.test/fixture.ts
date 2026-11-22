import { Effect } from "effect";
import { vi } from "vitest";
import {
	JobTestUids,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import { createMcpHarness, jsonToolInputFn } from "../support/createMcpHarness";
import { type ToolResult, toolJsonFn } from "../support/toolText";
import { ItemSectionMutationReceiptSchema } from "~studio/authoring-mcp/schema/ItemSectionMutationReceiptSchema";
import { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";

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
const ruleSet = ConditionSchema.shape.root.parse({
	type: "group" as const,
	operator: "and" as const,
	uid: U.readyRoot,
	title: "Ready",
	children: [
		{
			type: "time",
			min: 36_000_000,
			max: 54_000_000,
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
				min: 36_000_000,
				max: 54_000_000,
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
export const receiptFn = (result: ToolResult) =>
	ItemSectionMutationReceiptSchema.parse(toolJsonFn(result));

export const setupFn = async () => {
	if (ruleSet.type !== "group") throw new Error("Expected the Condition group fixture.");
	const notifyFn = vi.fn();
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
		{
			uid: U.interval,
			intervalMs: 1000,
			type: "sequence",
			outcome: [],
		},
	];
	const {
		client,
		project: before,
		repository,
		token: beforeToken,
	} = await createMcpHarness({
		notifyProjectChangedFn: notifyFn,
		project: {
			config,
			resources: jobTestResources,
		},
	});
	const callFn = (operations: readonly unknown[], token = beforeToken) =>
		client.callTool({
			name: "edit_item_sections",
			arguments: jsonToolInputFn({
				itemUid: U.forge,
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
