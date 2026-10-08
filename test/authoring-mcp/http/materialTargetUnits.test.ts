import { z } from "zod";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { readLineAuthoringFn } from "./support/readLineAuthoringFn";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(() => {
	vi.restoreAllMocks();
	return cleanupMcpHarnesses();
});

const material = {
	type: "materials" as const,
	query: {
		selector: {
			type: "item" as const,
			itemUid: "water",
		},
		distance: "far" as const,
	},
	mode: "reserve" as const,
	quantity: {
		min: 1,
		max: 1,
	},
};
const targetPaidMaterial = {
	...material,
	units: {
		cost: 1,
		from: "target" as const,
	},
};
const selfPaidMaterial = {
	...material,
	units: {
		cost: 1,
		from: "self" as const,
	},
};
const targetUnits = {
	type: "units" as const,
	query: {
		selector: {
			type: "item" as const,
			itemUid: "water",
		},
		distance: "close" as const,
	},
	units: {
		cost: 1,
		from: "target" as const,
	},
};
const selfUnits = {
	type: "units" as const,
	query: {
		selector: {
			type: "item" as const,
			itemUid: "owner",
		},
		distance: "self" as const,
	},
	units: {
		cost: 1,
		from: "self" as const,
	},
};

const setupFn = async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const projectId = "material-target-units";
	const first = createLine({
		uid: "line:owner:first",
	});
	const water = {
		...editorTestPayload.config.items.water,
		units: {
			amount: 10,
		},
	};
	const owner = {
		...water,
		uid: "owner",
		title: "Owner",
		units: {
			amount: 3,
		},
		lines: [
			first,
		],
	};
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
				items: {
					water,
					owner,
				},
			},
		}),
	);
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const readFn = () => Effect.runPromise(repository.readProjectFx(projectId));
	const callFn = (name: string, input: object) =>
		client.callTool({
			name,
			arguments: jsonToolInputFn(input),
		});
	return {
		client,
		repository,
		readFn,
		callFn,
		first,
	};
};

it("rejects a Units input without complete explicit payment across item and line writes", async () => {
	const { client, readFn, callFn, first } = await setupFn();
	const before = await readFn();
	if (before === null) throw new Error("Missing fixture project.");
	const line = readLineAuthoringFn(first);
	const canonicalBefore = await client.callTool({
		name: "item_read",
		arguments: {
			format: "json",
			itemUid: "owner",
		},
	});
	for (const [input, suffix] of [
		[
			{
				type: "units",
				query: targetUnits.query,
			},
			"units",
		],
		[
			{
				type: "units",
				query: targetUnits.query,
				units: {
					from: "target",
				},
			},
			"units.cost",
		],
		[
			{
				type: "units",
				query: targetUnits.query,
				units: {
					cost: 1,
				},
			},
			"units.from",
		],
	] as const) {
		const invalidLine = {
			...line,
			input: [
				input,
			],
		};
		for (const { name, value, path } of [
			{
				name: "create_item",
				value: {
					title: "Incomplete Units payment",
					lines: [
						invalidLine,
					],
				},
				path: `lines[0].input[0].${suffix}`,
			},
			{
				name: "edit_item",
				value: {
					itemUid: "owner",
					revision: before.revision,
					patch: {
						lines: [
							{
								...first,
								input: [
									input,
								],
							},
						],
					},
				},
				path: `patch.lines[0].input[0].${suffix}`,
			},
			{
				name: "create_item_line",
				value: {
					itemUid: "owner",
					revision: before.revision,
					line: invalidLine,
				},
				path: `line.input[0].${suffix}`,
			},
			{
				name: "replace_item_line",
				value: {
					itemUid: "owner",
					revision: before.revision,
					lineUid: first.uid,
					line: invalidLine,
				},
				path: `line.input[0].${suffix}`,
			},
		]) {
			const response = await callFn(name, value);
			expect(response.isError, name).toBe(true);
			expect(response.content[0], name).toMatchObject({
				text: expect.stringContaining(path),
			});
			expect(await readFn(), name).toEqual(before);
		}
	}
	const invalidLine = {
		...line,
		input: [
			{
				type: "units",
				query: targetUnits.query,
			},
		],
	};
	const batch = await callFn("edit_item_lines", {
		revision: before.revision,
		operations: [
			{
				operation: "create",
				itemUid: "water",
				line,
			},
			{
				operation: "replace",
				itemUid: "owner",
				lineUid: first.uid,
				line: invalidLine,
			},
		],
	});
	expect(batch.isError).toBe(true);
	expect(batch.content[0]).toMatchObject({
		text: expect.stringContaining("operations[1].line.input[0].units"),
	});
	expect(await readFn()).toEqual(before);
	const canonicalAfter = await client.callTool({
		name: "item_read",
		arguments: {
			format: "json",
			itemUid: "owner",
		},
	});
	expect(canonicalAfter).toEqual(canonicalBefore);
	const validation = await client.callTool({
		name: "validate_project",
		arguments: {
			includeWarnings: false,
		},
	});
	expect(validation.content[0]).toMatchObject({
		text: expect.stringContaining("Errors: 0"),
	});
});

it("rejects inline material Unit costs before every direct or batch write", async () => {
	const { repository, readFn, callFn, first } = await setupFn();
	const before = await readFn();
	if (before === null) throw new Error("Missing fixture project.");
	const line = readLineAuthoringFn(first);
	const itemWrite = vi.spyOn(repository, "upsertItemFx");
	const batchWrite = vi.spyOn(repository, "replaceConfigFx");
	for (const invalidMaterial of [
		selfPaidMaterial,
		targetPaidMaterial,
	]) {
		const invalidLine = {
			...line,
			input: [
				invalidMaterial,
			],
		};
		for (const { name, input, path } of [
			{
				name: "create_item",
				input: {
					title: "Invalid inline payer",
					lines: [
						invalidLine,
					],
				},
				path: "lines[0].input[0].units",
			},
			{
				name: "edit_item",
				input: {
					itemUid: "owner",
					revision: before.revision,
					patch: {
						lines: [
							{
								...first,
								input: [
									invalidMaterial,
								],
							},
						],
					},
				},
				path: "patch.lines[0].input[0].units",
			},
			{
				name: "create_item_line",
				input: {
					itemUid: "owner",
					revision: before.revision,
					line: invalidLine,
				},
				path: "line.input[0].units",
			},
			{
				name: "replace_item_line",
				input: {
					itemUid: "owner",
					revision: before.revision,
					lineUid: first.uid,
					line: invalidLine,
				},
				path: "line.input[0].units",
			},
			{
				name: "edit_item_lines",
				input: {
					revision: before.revision,
					operations: [
						{
							operation: "create",
							itemUid: "water",
							line,
						},
						{
							operation: "replace",
							itemUid: "owner",
							lineUid: first.uid,
							line: invalidLine,
						},
					],
				},
				path: "operations[1].line.input[0].units",
			},
		]) {
			if (
				invalidMaterial.units.from === "self" &&
				name !== "create_item" &&
				name !== "create_item_line"
			)
				continue;
			const response = await callFn(name, input);
			expect(response.isError, name).toBe(true);
			const expected =
				invalidMaterial.units.from === "target" &&
				name !== "create_item" &&
				name !== "create_item_line"
					? `${path}.from: Material inputs can pay Units only from self`
					: `${path}: Unrecognized key: "units"`;
			expect(response.content[0], name).toMatchObject({
				text: expect.stringContaining(expected),
			});
			expect(await readFn(), name).toEqual(before);
		}
	}
	expect(itemWrite).not.toHaveBeenCalled();
	expect(batchWrite).not.toHaveBeenCalled();
});

it("roundtrips a canonical Material self cost through complete replacement", async () => {
	const { client, readFn, callFn, first } = await setupFn();
	let project = await readFn();
	if (project === null) throw new Error("Missing fixture project.");
	const edited = await callFn("edit_item", {
		itemUid: "owner",
		revision: project.revision,
		patch: {
			lines: [
				{
					...first,
					input: [
						selfPaidMaterial,
					],
				},
			],
		},
	});
	expect(edited.isError).not.toBe(true);
	project = await readFn();
	if (project === null) throw new Error("Missing edited project.");
	const canonical = await client.callTool({
		name: "item_line_json",
		arguments: {
			itemUid: "owner",
			lineUid: first.uid,
		},
	});
	const content = canonical.content[0];
	if (content?.type !== "text") throw new Error("Missing canonical Line.");
	const read = z
		.object({
			line: z
				.object({
					uid: z.string(),
				})
				.passthrough(),
		})
		.parse(JSON.parse(content.text));
	const { uid: _uid, ...line } = read.line;
	const replaced = await callFn("replace_item_line", {
		itemUid: "owner",
		lineUid: first.uid,
		revision: project.revision,
		line,
	});
	expect(replaced.isError).not.toBe(true);
	project = await readFn();
	expect(project?.config.itemById.get("owner")?.lines[0]?.input).toEqual([
		selfPaidMaterial,
	]);
});

it("binds self payment to the saved owner and rejects owners without Units", async () => {
	const { readFn, callFn, first } = await setupFn();
	const line = readLineAuthoringFn(first);
	const mismatched = {
		...selfUnits,
		query: material.query,
	};
	const before = await readFn();
	if (before === null) throw new Error("Missing fixture project.");
	const invalid = await callFn("create_item", {
		title: "No supply",
		lines: [
			{
				...line,
				input: [
					mismatched,
				],
			},
		],
	});
	expect(invalid.isError).toBe(true);
	expect(invalid.content[0]).toMatchObject({
		text: expect.stringContaining("Enable Units on this item before selecting Self"),
	});
	expect(await readFn()).toEqual(before);

	const created = await callFn("create_item", {
		title: "Own supply",
		units: {
			amount: 2,
		},
		lines: [
			{
				...line,
				input: [
					mismatched,
				],
			},
		],
	});
	expect(created.isError).not.toBe(true);
	const createdText = created.content[0];
	if (createdText?.type !== "text") throw new Error("Missing created Item.");
	const uid = createdText.text.match(/UID: (\S+)/)?.[1];
	if (uid === undefined) throw new Error("Missing created UID.");
	let project = await readFn();
	expect(project?.config.itemById.get(uid)?.lines[0]?.input[0]).toMatchObject({
		query: {
			distance: "self",
			selector: {
				type: "item",
				itemUid: uid,
			},
		},
	});
	if (project === null) throw new Error("Missing created project.");
	const batch = await callFn("edit_item_lines", {
		revision: project.revision,
		operations: [
			{
				operation: "replace",
				itemUid: "owner",
				lineUid: first.uid,
				line: {
					...line,
					input: [
						mismatched,
					],
				},
			},
		],
	});
	expect(batch.isError).not.toBe(true);
	project = await readFn();
	expect(project?.config.itemById.get("owner")?.lines[0]?.input[0]).toMatchObject({
		query: {
			distance: "self",
			selector: {
				type: "item",
				itemUid: "owner",
			},
		},
	});
});

it("keeps separate Material, self Units and target Units inputs readable and project-valid", async () => {
	const { client, readFn, callFn, first } = await setupFn();
	let project = await readFn();
	if (project === null) throw new Error("Missing fixture project.");
	const line = readLineAuthoringFn(first);
	const created = await callFn("create_item", {
		title: "Material without cost",
		lines: [
			{
				...line,
				input: [
					material,
				],
			},
		],
	});
	expect(created.isError).not.toBe(true);
	const createdText = created.content[0];
	if (createdText?.type !== "text") throw new Error("Missing create_item response.");
	const createdUid = createdText.text.match(/UID: (\S+)/)?.[1];
	if (createdUid === undefined) throw new Error("Missing created Item UID.");
	project = await readFn();
	if (project === null) throw new Error("Missing created project.");
	const edited = await callFn("edit_item", {
		itemUid: "owner",
		revision: project.revision,
		patch: {
			lines: [
				{
					...first,
					input: [
						material,
						selfUnits,
					],
				},
			],
		},
	});
	expect(edited.isError).not.toBe(true);
	project = await readFn();
	if (project === null) throw new Error("Missing edited project.");
	const added = await callFn("create_item_line", {
		itemUid: "owner",
		revision: project.revision,
		line: {
			...line,
			input: [
				targetUnits,
			],
		},
	});
	expect(added.isError).not.toBe(true);
	const canonical = await client.callTool({
		name: "item_read",
		arguments: {
			format: "json",
			itemUid: "owner",
		},
	});
	const canonicalText = canonical.content[0];
	// biome-ignore lint/plugin/review-if-heavy-block: This scenario verifies ordered MCP writes, then validates each returned document before reading its payload.
	if (canonicalText?.type !== "text") throw new Error("Missing canonical Item.");
	const item = z
		.object({
			item: z.object({
				lines: z.array(
					z.object({
						input: z.array(z.unknown()),
					}),
				),
			}),
		})
		.parse(JSON.parse(canonicalText.text));
	expect(item.item.lines.map((entry) => entry.input)).toEqual([
		[
			material,
			selfUnits,
		],
		[
			targetUnits,
		],
	]);
	const newItem = await client.callTool({
		name: "item_read",
		arguments: {
			format: "json",
			itemUid: createdUid,
		},
	});
	expect(newItem.content[0]).toMatchObject({
		text: expect.stringContaining('"type":"materials"'),
	});
	const validation = await client.callTool({
		name: "validate_project",
		arguments: {
			includeWarnings: false,
		},
	});
	expect(validation.content[0]).toMatchObject({
		text: expect.stringContaining("Errors: 0"),
	});
});
