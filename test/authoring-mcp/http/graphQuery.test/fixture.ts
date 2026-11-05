import { Effect } from "effect";
import { expect } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import { connectMcpClient, createMcpHarness } from "../support/createMcpHarness";

export const toolJsonFn = <T>(result: { content?: unknown; isError?: unknown }): T => {
	return JSON.parse(toolTextFn(result));
};

export const createGraphDiscoveryFixtureFn = async () => {
	const harness = await createMcpHarness();
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		meta: {
			...base.meta,
			id: "graph-discovery",
		},
		items: {
			puppy: {
				...base.items.forge,
				uid: "puppy",
				title: "Beagle Puppy",
				description: "PRIVATE_ITEM_DOCUMENT",
				interactions: [
					{
						uid: "interaction:e8896fdb1d309f0310c18d43",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "fawn",
						},
						dragged: [
							{
								lineUid: "interaction-line:e8896fdb1d309f0310c18d43:dragged",
								weight: 1,
							},
						],
						receiver: [
							{
								lineUid: "interaction-line:e8896fdb1d309f0310c18d43:target",
								weight: 1,
							},
						],
					},
					{
						uid: "interaction:c6f9e7c6530937203d10bac3",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "paired",
						},
						dragged: [
							{
								lineUid: "interaction-line:c6f9e7c6530937203d10bac3:dragged",
								weight: 1,
							},
						],
					},
				],
				lines: [
					...[
						{
							...base.items.forge!.lines[0],
							uid: "line:puppy:feed",
							title: "Feed Puppy",
							description: "PRIVATE_LINE_DOCUMENT",
							input: [
								{
									type: "materials",
									mode: "consume",
									quantity: 1,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "fawn",
										},
									},
								},
							],
						},
					],
					{
						uid: "interaction-line:e8896fdb1d309f0310c18d43:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "replace",
													itemUid: "paired",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction-line:e8896fdb1d309f0310c18d43:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction-line:c6f9e7c6530937203d10bac3:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													enable: "condition:always",
													disable: "condition:never",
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
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:puppy:feed",
							lineUid: "line:puppy:feed",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			fawn: {
				...base.items.water,
				uid: "fawn",
				title: "Fawn",
				interactions: [
					{
						uid: "interaction:205d72f83b98f9f5ba712be4",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "puppy",
						},
						dragged: [
							{
								lineUid: "interaction-line:205d72f83b98f9f5ba712be4:dragged",
								weight: 1,
							},
						],
						receiver: [
							{
								lineUid: "interaction-line:205d72f83b98f9f5ba712be4:target",
								weight: 1,
							},
						],
					},
				],
				lines: [
					{
						uid: "interaction-line:205d72f83b98f9f5ba712be4:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "replace",
													itemUid: "paired",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction-line:205d72f83b98f9f5ba712be4:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													enable: "condition:always",
													disable: "condition:never",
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
			paired: {
				...base.items.tool,
				uid: "paired",
				title: "Beagle Puppy With Fawn",
			},
		},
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
	await Effect.runPromise(harness.ownership.startLocalFx);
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
