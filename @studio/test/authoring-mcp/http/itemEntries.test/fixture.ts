import { Effect } from "effect";
import { vi } from "vitest";
import {
	JobTestUids,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import { createMcpHarness, jsonToolInputFn } from "../support/createMcpHarness";
import { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";

export const ItemEntryTestUids = {
	...JobTestUids,
	thirdLine: 103,
	newLine: 104,
	energy: 6001,
	peer: 6003,
	ready: 6004,
	readyRoot: 6005,
	interval: 6008,
	wash: 6010,
	soak: 6011,
} as const;
const U = ItemEntryTestUids;

export const counter = InitialCounterSchema.parse({
	uid: U.energy,
	initial: 5,
	min: 0,
	max: 10,
});
export const condition = ConditionSchema.parse({
	uid: U.ready,
	title: "Ready",
	root: {
		type: "group",
		operator: "and",
		uid: U.readyRoot,
		title: "Ready",
		children: [
			{
				type: "time",
				min: 36_000_000,
				max: 54_000_000,
			},
		],
	},
});
export const wash = InteractionSchema.parse({
	uid: U.wash,
	on: "apply",
	selector: {
		type: "item",
		itemUid: U.forge,
	},
	receiver: {
		type: "sequence",
		outcome: [],
	},
});

/** Forge owns three Lines, two Counters and one Interval; water owns one Interaction. */
export const setupFn = async () => {
	const notifyFn = vi.fn();
	const config = createJobTestConfig();
	config.counters = [
		{
			uid: U.energy,
			title: "Energy",
		},
		{
			uid: U.peer,
			title: "Peer",
		},
	];
	const forge = config.items[U.forge];
	const [line] = forge.production?.lines ?? [];
	if (line === undefined) throw new Error("Missing fixture Line.");
	forge.counters = [
		counter,
		{
			...counter,
			uid: U.peer,
		},
	];
	forge.production = {
		lines: [
			line,
			{
				...line,
				uid: U.slowLine,
				title: "Slow",
			},
			{
				...line,
				uid: U.thirdLine,
				title: "Third",
			},
		],
	};
	forge.interval = [
		{
			uid: U.interval,
			intervalMs: 1000,
			type: "sequence",
			outcome: [],
		},
	];
	config.items[U.water].interactions = [
		wash,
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
	const editFn = (items: readonly unknown[], token = beforeToken) =>
		client.callTool({
			name: "edit_items",
			arguments: jsonToolInputFn({
				token,
				items,
			}),
		});
	const readItemFn = (args: Record<string, unknown>) =>
		client.callTool({
			name: "item_read",
			arguments: args,
		});
	const readProjectFn = async () => {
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
		editFn,
		readItemFn,
		readProjectFn,
	};
};
