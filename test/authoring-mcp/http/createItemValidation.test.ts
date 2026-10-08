import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const lineFn = (
	title: string,
	trigger: "manual" | "clock-interval" | "item-termination",
	defaultLine: boolean,
) => ({
	title,
	trigger,
	...(trigger === "item-termination"
		? {
				terminationCause: "expired",
			}
		: {}),
	default: defaultLine,
	show: true,
	enable: true,
	runtimeMs: 0,
	input: [],
	rules: [],
});

it("explains invalid create_item lines without persisting a candidate or changing revision", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const projectId = "create-item-validation";
	await Effect.runPromise(
		repository.createProjectFx({
			...editorTestPayload,
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestPayload.config,
				meta: {
					...editorTestPayload.config.meta,
					id: projectId,
				},
			},
		}),
	);
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const before = await Effect.runPromise(repository.readProjectFx(projectId));
	const writeSpy = vi.spyOn(repository, "upsertItemFx");
	const duplicateDefault = await client.callTool({
		name: "create_item",
		arguments: jsonToolInputFn({
			title: "Two defaults",
			lines: [
				lineFn("First", "manual", true),
				lineFn("Second", "manual", true),
			],
		}),
	});
	expect(duplicateDefault.isError).toBe(true);
	expect(duplicateDefault.content[0]).toMatchObject({
		text: expect.stringMatching(
			/lines\[1\]\.default: Item .* marks both .* and .* as authored default lines\./,
		),
	});
	expect(await Effect.runPromise(repository.readProjectFx(projectId))).toEqual(before);
	for (const field of [
		"clock",
		"triger",
	] as const) {
		const response = await client.callTool({
			name: "create_item",
			arguments: jsonToolInputFn({
				title: `Unknown ${field}`,
				interval: {
					intervalMs: 1000,
				},
				lines: [
					{
						...lineFn("Legacy clock", "manual", false),
						[field]: true,
					},
				],
			}),
		});
		expect(response.isError).toBe(true);
		expect(response.content[0]).toMatchObject({
			text: expect.stringContaining(`lines[0].${field}: Unrecognized key: "${field}"`),
		});
		expect(await Effect.runPromise(repository.readProjectFx(projectId))).toEqual(before);
	}
	for (const line of [
		{
			...lineFn("Missing cause", "item-termination", false),
			terminationCause: undefined,
		},
		{
			...lineFn("Wrong cause", "manual", false),
			terminationCause: "expired",
		},
	]) {
		const response = await client.callTool({
			name: "create_item",
			arguments: jsonToolInputFn({
				title: line.title,
				lines: [
					line,
				],
			}),
		});
		expect(response.isError).toBe(true);
		expect(response.content[0]).toMatchObject({
			text: expect.stringContaining(
				"lines[0].terminationCause: Termination lines require a cause; other lines cannot have one.",
			),
		});
		expect(await Effect.runPromise(repository.readProjectFx(projectId))).toEqual(before);
	}
	for (const { input, path } of [
		{
			input: {
				title: "Invalid interval",
				interval: {
					intervalMs: 1000,
				},
				lines: [
					lineFn("Wander", "clock-interval", true),
				],
			},
			path: "lines[0].default",
		},
		{
			input: {
				title: "Invalid termination",
				lifetime: {
					durationMs: 1000,
				},
				lines: [
					lineFn("Expire", "item-termination", true),
				],
			},
			path: "lines[0].default",
		},
		{
			input: {
				title: "Invalid third line",
				interval: {
					intervalMs: 1000,
				},
				lines: [
					lineFn("Manual", "manual", false),
					lineFn("Another manual", "manual", false),
					lineFn("Wander", "clock-interval", true),
				],
			},
			path: "lines[2].default",
		},
	]) {
		const response = await client.callTool({
			name: "create_item",
			arguments: jsonToolInputFn(input),
		});
		expect(response.isError).toBe(true);
		const content = response.content[0];
		if (content?.type !== "text") throw new Error("Missing create_item error text.");
		expect(content.text).toContain(`${path}: Only a manual line can be Default.`);
		expect(content.text).toContain("Invalid tool input");
		expect(content.text).not.toContain("Created item.");
		expect(await Effect.runPromise(repository.readProjectFx(projectId))).toEqual(before);
	}
	const manyIssues = await client.callTool({
		name: "create_item",
		arguments: jsonToolInputFn({
			title: "Several invalid lines",
			interval: {
				intervalMs: 1000,
			},
			lines: Array.from(
				{
					length: 4,
				},
				(_, index) => lineFn(`Wander ${index}`, "clock-interval", true),
			),
		}),
	});
	expect(manyIssues.isError).toBe(true);
	expect(manyIssues.content[0]).toMatchObject({
		text: expect.stringContaining("1 more validation issue(s)"),
	});
	expect(await Effect.runPromise(repository.readProjectFx(projectId))).toEqual(before);
	expect(writeSpy).not.toHaveBeenCalled();
	const { trigger: _trigger, ...implicitManualLine } = lineFn("Implicit manual", "manual", false);

	for (const input of [
		{
			title: "Valid manual default",
			interval: {
				intervalMs: 1250,
			},
			lines: [
				lineFn("Work", "manual", true),
			],
		},
		{
			title: "Valid omitted trigger",
			lines: [
				implicitManualLine,
			],
		},
		{
			title: "Valid passive",
		},
	]) {
		const response = await client.callTool({
			name: "create_item",
			arguments: jsonToolInputFn(input),
		});
		expect(response.isError).not.toBe(true);
		const content = response.content[0];
		if (content?.type !== "text") throw new Error("Missing create_item success text.");
		expect(content.text).toContain("Created item.");
	}
	const after = await Effect.runPromise(repository.readProjectFx(projectId));
	expect(after?.revision).toBeGreaterThan(before?.revision ?? 0);
	expect(writeSpy).toHaveBeenCalledTimes(3);
	expect(Array.from(after!.config.itemById.values()).map((item) => item.title)).toEqual(
		expect.arrayContaining([
			"Valid manual default",
			"Valid omitted trigger",
			"Valid passive",
		]),
	);
	const implicitManualItem = Array.from(after!.config.itemById.values()).find(
		(item) => item.title === "Valid omitted trigger",
	);
	expect(implicitManualItem?.lines[0]?.trigger).toBe("manual");
	const canonicalRead = await client.callTool({
		name: "item_read",
		arguments: {
			format: "json",
			itemUid: implicitManualItem!.uid,
		},
	});
	expect(canonicalRead.isError).not.toBe(true);
	expect(canonicalRead.content[0]).toMatchObject({
		text: expect.stringContaining('"trigger":"manual"'),
	});
	const validation = await client.callTool({
		name: "validate_project",
		arguments: {},
	});
	expect(validation.content[0]).toMatchObject({
		text: expect.not.stringContaining("line:multiple-selections"),
	});
});
