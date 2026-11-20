// long-file: 273 lines; one synthetic graph project fixture.
import { Effect } from "effect";
import { expect } from "vitest";
import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createJobTestConfig,
	JobTestUids,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import { connectMcpClient, createMcpHarness } from "../support/createMcpHarness";

export const toolJsonFn = <T>(result: { content?: unknown; isError?: unknown }): T => {
	return JSON.parse(toolTextFn(result));
};

export const createGraphDiscoveryFixtureFn = async () => {
	const harness = await createMcpHarness();
	const base = createJobTestConfig();
	const feedLine = {
		...base.items[JobTestUids.forge]!.production!.lines[0],
		runWhile: undefined,
		uid: 501,
		title: "Feed Puppy",
		description: "PRIVATE_LINE_DOCUMENT",
		input: [
			{
				type: "materials",
				quantity: 1,
				query: {
					distance: "far",
					selector: {
						type: "item",
						itemUid: 102,
					},
				},
			},
		],
	};
	const config = GameConfigSchema.parse({
		...base,
		counters: [],
		meta: {
			...base.meta,
			id: "graph-discovery",
		},
		items: {
			101: {
				...base.items[JobTestUids.forge],
				conditions: timeConditions({
					daytime: 2001,
					daytimeRuleSet: 2002,
					nighttime: 2003,
					nighttimeRuleSet: 2004,
				}).conditions,
				uid: 101,
				title: "Beagle Puppy",
				description: "PRIVATE_ITEM_DOCUMENT",
				interactions: [
					{
						uid: 9001,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: 102,
						},
						dragged: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
												},
											],
										},
									],
								},
							],
						},
						receiver: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "replace",
													itemUid: 103,
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: 9002,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: 103,
						},
						dragged: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
												},
											],
										},
									],
								},
							],
						},
					},
				],

				production: {
					lines: [
						{
							...feedLine,
							uid: 501,
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
			},
			102: {
				...base.items[JobTestUids.water],
				uid: 102,
				title: "Fawn",
				interactions: [
					{
						uid: 9003,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: 101,
						},
						dragged: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
												},
											],
										},
									],
								},
							],
						},
						receiver: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "replace",
													itemUid: 103,
												},
											],
										},
									],
								},
							],
						},
					},
				],
			},
			103: {
				...base.items[JobTestUids.tool],
				uid: 103,
				title: "Beagle Puppy With Fawn",
			},
		},
		groups: [],
	});
	await Effect.runPromise(
		harness.repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: jobTestResources,
		}),
	);
	harness.ownership.setProjectContextFn(config.meta.id);
	return {
		...harness,
		config,
		client: await connectMcpClient(harness.port),
	};
};

export const toolTextFn = (result: { content?: unknown; isError?: unknown }): string => {
	expect(result.isError).not.toBe(true);
	if (!Array.isArray(result.content) || result.content.length !== 1)
		throw new Error("Expected one MCP content block.");
	const content: unknown = result.content[0];
	if (content === null || typeof content !== "object")
		throw new Error("Expected MCP text content.");
	const text = Reflect.get(content, "text");
	if (Reflect.get(content, "type") !== "text" || typeof text !== "string")
		throw new Error("Expected MCP text content.");
	return text;
};

/** Extract only the exact continuation/hydration tokens an MCP caller must be able to reuse. */
export const graphTextFn = (result: { content?: unknown; isError?: unknown }) => {
	const text = toolTextFn(result);
	const token = '"(?:\\\\.|[^"\\\\])*"|[^\\s;]+';
	const decodeFn = (value: string): string => (value.startsWith('"') ? JSON.parse(value) : value);
	const headerFn = (name: string) => {
		const value = new RegExp(`^${name}: (${token})$`, "m").exec(text)?.[1];
		if (value === undefined) throw new Error(`Missing graph ${name} header.`);
		return decodeFn(value);
	};
	const idsFn = (name: string): string[] => [
		...new Set(
			[
				...text.matchAll(new RegExp(`${name}=(${token})`, "g")),
			].map((match) => decodeFn(match[1]!)),
		),
	];
	const cursor = new RegExp(`^Cursor: (${token})$`, "m").exec(text)?.[1];
	const revision = /^Revision: (\d+)$/m.exec(text)?.[1];
	if (revision === undefined) throw new Error("Missing graph Revision header.");
	return {
		text,
		projectId: headerFn("Project"),
		revision: Number(revision),
		snapshotId: headerFn("Snapshot"),
		operationIds: idsFn("operationId"),
		lineUids: idsFn("lineUid"),
		nextCursor: cursor === undefined ? undefined : decodeFn(cursor),
	};
};
