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

it("rejects material target costs before every direct or batch write", async () => {
	const { repository, readFn, callFn, first } = await setupFn();
	const before = await readFn();
	if (before === null) throw new Error("Missing fixture project.");
	const line = readLineAuthoringFn(first);
	const invalidLine = {
		...line,
		input: [
			targetPaidMaterial,
		],
	};
	const itemWrite = vi.spyOn(repository, "upsertItemFx");
	const batchWrite = vi.spyOn(repository, "replaceConfigFx");
	for (const { name, input, path } of [
		{
			name: "create_item",
			input: {
				title: "Invalid target payer",
				lines: [
					invalidLine,
				],
			},
			path: "lines[0].input[0].units.from",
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
								targetPaidMaterial,
							],
						},
					],
				},
			},
			path: "patch.lines[0].input[0].units.from",
		},
		{
			name: "create_item_line",
			input: {
				itemUid: "owner",
				revision: before.revision,
				line: invalidLine,
			},
			path: "line.input[0].units.from",
		},
		{
			name: "replace_item_line",
			input: {
				itemUid: "owner",
				revision: before.revision,
				lineUid: first.uid,
				line: invalidLine,
			},
			path: "line.input[0].units.from",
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
			path: "operations[1].line.input[0].units.from",
		},
	]) {
		const response = await callFn(name, input);
		expect(response.isError, name).toBe(true);
		expect(response.content[0], name).toMatchObject({
			text: expect.stringContaining(path),
		});
		expect(response.content[0], name).toMatchObject({
			text: expect.stringContaining("Material inputs can pay Units only from self"),
		});
		expect(await readFn(), name).toEqual(before);
	}
	expect(itemWrite).not.toHaveBeenCalled();
	expect(batchWrite).not.toHaveBeenCalled();
});

it("keeps valid material and target Units inputs readable and project-valid", async () => {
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
						selfPaidMaterial,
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
		name: "item_json",
		arguments: {
			itemUid: "owner",
		},
	});
	const canonicalText = canonical.content[0];
	if (canonicalText?.type !== "text") throw new Error("Missing canonical Item.");
	const item = JSON.parse(canonicalText.text) as {
		item: {
			lines: {
				input: unknown[];
			}[];
		};
	};
	expect(item.item.lines.map((entry) => entry.input)).toEqual([
		[
			selfPaidMaterial,
		],
		[
			targetUnits,
		],
	]);
	const newItem = await client.callTool({
		name: "item_json",
		arguments: {
			itemUid: createdUid,
		},
	});
	expect(newItem.content[0]).toMatchObject({
		text: expect.stringContaining('"type": "materials"'),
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
