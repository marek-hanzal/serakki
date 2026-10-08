import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { z } from "zod";
import { readLineAuthoringFn } from "./support/readLineAuthoringFn";
import { Effect, Result } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { mutateItemLineFx } from "~/authoring-mcp/tool/mutateItemLineFx";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const setupFn = async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = createJobTestConfig();
	const projectId = "line-mutations";
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...config,
				meta: {
					...config.meta,
					id: projectId,
				},
			},
			resources: jobTestResources,
		}),
	);
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const readFn = async () => {
		const project = await Effect.runPromise(repository.readProjectFx(projectId));
		if (project === null) throw new Error("Missing fixture project");
		return project;
	};
	return {
		client,
		repository,
		notifyFn,
		readFn,
		projectId,
	};
};

it("rejects a missing Template outcome through HTTP without persisting the line or notifying the Editor", async () => {
	const { client, notifyFn, readFn } = await setupFn();
	const before = await readFn();
	const result = await client.callTool({
		name: "create_item_line",
		arguments: jsonToolInputFn({
			itemUid: "forge",
			revision: before.revision,
			line: {
				...readLineAuthoringFn(requireConfigItem(before.config, "forge").lines[0]!),
				outcome: [
					{
						weight: 1,
						rules: [],
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "template",
										templateUid: "missing-template",
										rules: [],
									},
								],
							},
						],
					},
				],
			},
		}),
	});
	expect(result.isError).toBe(true);
	expect(result.content[0]).toMatchObject({
		text: expect.stringContaining("template missing-template does not exist"),
	});
	expect(await readFn()).toEqual(before);
	expect(notifyFn).not.toHaveBeenCalled();
});

it("rejects unknown Line fields through focused creation, replacement, and item editing", async () => {
	const { client, repository, readFn } = await setupFn();
	const before = await readFn();
	const first = requireConfigItem(before.config, "forge").lines[0]!;
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	for (const { name, arguments: input, path } of [
		{
			name: "create_item_line",
			arguments: {
				itemUid: "forge",
				revision: before.revision,
				line: {
					...readLineAuthoringFn(first),
					clock: true,
				},
			},
			path: "line.clock",
		},
		{
			name: "replace_item_line",
			arguments: {
				itemUid: "forge",
				revision: before.revision,
				lineUid: first.uid,
				line: {
					...readLineAuthoringFn(first),
					clock: true,
				},
			},
			path: "line.clock",
		},
		{
			name: "edit_item",
			arguments: {
				itemUid: "forge",
				revision: before.revision,
				patch: {
					lines: [
						{
							...first,
							clock: true,
						},
					],
				},
			},
			path: "patch.lines[0].clock",
		},
	]) {
		const response = await client.callTool({
			name,
			arguments: jsonToolInputFn(input),
		});
		expect(response.isError).toBe(true);
		expect(response.content[0]).toMatchObject({
			text: expect.stringContaining(path),
		});
		expect(await readFn()).toEqual(before);
	}
	expect(writeSpy).not.toHaveBeenCalled();
});

it("appends and deletes exact lines without losing other item fields, rejecting invalid identity and incomplete input", async () => {
	const { client, notifyFn, readFn } = await setupFn();
	const before = await readFn();
	const first = requireConfigItem(before.config, "forge").lines[0]!;
	const added = {
		...readLineAuthoringFn(first),
		title: "Second line",
	};
	const callFn = (name: string, input: object) =>
		client.callTool({
			name,
			arguments: jsonToolInputFn(input),
		});
	const created = await callFn("create_item_line", {
		itemUid: "forge",
		revision: before.revision,
		line: added,
	});
	expect(created.isError).not.toBe(true);
	const afterCreate = await readFn();
	const canonicalAdded = requireConfigItem(afterCreate.config, "forge").lines[1]!;
	expect(canonicalAdded).toEqual({
		...added,
		uid: expect.any(String),
	});
	expect(canonicalAdded.uid).not.toBe(first.uid);
	expect(created.content[0]).toMatchObject({
		text: expect.stringContaining(`Line UID: ${canonicalAdded.uid}`),
	});
	expect(Object.fromEntries(afterCreate.config.itemById)).toEqual({
		...Object.fromEntries(before.config.itemById),
		forge: {
			...requireConfigItem(before.config, "forge"),
			lines: [
				first,
				canonicalAdded,
			],
		},
	});
	expect(created.content[0]).toMatchObject({
		text: expect.stringContaining(`Revision: ${afterCreate.revision}`),
	});
	for (const input of [
		{
			itemUid: "forge",
			revision: afterCreate.revision,
			line: {
				...added,
				uid: canonicalAdded.uid,
			},
		},
		{
			itemUid: "forge",
			revision: before.revision,
			line: {
				...added,
			},
		},
		{
			itemUid: "forge",
			revision: afterCreate.revision,
			line: {
				...added,
				enable: undefined,
			},
		},
		{
			itemUid: "missing",
			revision: afterCreate.revision,
			line: added,
		},
	])
		expect((await callFn("create_item_line", input)).isError).toBe(true);
	for (const input of [
		{
			itemUid: "forge",
			revision: afterCreate.revision,
			lineUid: "missing",
		},
		{
			itemUid: "forge",
			revision: before.revision,
			lineUid: first.uid,
		},
	])
		expect((await callFn("delete_item_line", input)).isError).toBe(true);
	expect((await readFn()).revision).toBe(afterCreate.revision);
	expect(notifyFn).toHaveBeenCalledTimes(1);

	const deleted = await callFn("delete_item_line", {
		itemUid: "forge",
		revision: afterCreate.revision,
		lineUid: first.uid,
	});
	expect(deleted.isError).not.toBe(true);
	const afterDelete = await readFn();
	expect(Object.fromEntries(afterDelete.config.itemById)).toEqual({
		...Object.fromEntries(before.config.itemById),
		forge: {
			...requireConfigItem(before.config, "forge"),
			lines: [
				canonicalAdded,
			],
		},
	});
	expect(deleted.content[0]).toMatchObject({
		text: expect.stringContaining(`Revision: ${afterDelete.revision}`),
	});
	expect(notifyFn).toHaveBeenCalledTimes(2);
});

it("selects a newly created manual Default Line and reports the previous selection", async () => {
	const { client, repository, readFn } = await setupFn();
	const first = requireConfigItem((await readFn()).config, "forge").lines[0]!;
	const createDefaultFn = async (revision: number, title: string) =>
		client.callTool({
			name: "create_item_line",
			arguments: jsonToolInputFn({
				itemUid: "forge",
				revision,
				line: {
					...readLineAuthoringFn(first),
					title,
					default: true,
				},
			}),
		});
	const initial = await readFn();
	const firstCreated = await createDefaultFn(initial.revision, "First Default");
	expect(firstCreated.isError).not.toBe(true);
	const selected = await readFn();
	const selectedUid = requireConfigItem(selected.config, "forge").lines[1]!.uid;
	const secondCreated = await createDefaultFn(selected.revision, "Second Default");
	expect(secondCreated.isError).not.toBe(true);
	expect(secondCreated.content[0]).toMatchObject({
		text: expect.stringContaining(`Disabled previous Default Line UID: ${selectedUid}`),
	});
	const after = await readFn();
	expect(requireConfigItem(after.config, "forge").lines.map((line) => line.default)).toEqual([
		false,
		false,
		true,
	]);
	const canonical = await client.callTool({
		name: "item_read",
		arguments: {
			format: "json",
			itemUid: "forge",
		},
	});
	const canonicalContent = canonical.content[0];
	if (canonicalContent?.type !== "text") throw new Error("Missing canonical item.");
	const canonicalItem = z
		.object({
			revision: z.number(),
			item: z.object({
				lines: z.array(
					z.object({
						uid: z.string(),
						default: z.boolean(),
					}),
				),
			}),
		})
		.parse(JSON.parse(canonicalContent.text));
	expect(canonicalItem.revision).toBe(after.revision);
	expect(
		canonicalItem.item.lines.map((line) => [
			line.uid,
			line.default,
		]),
	).toEqual(
		requireConfigItem(after.config, "forge").lines.map((line) => [
			line.uid,
			line.default,
		]),
	);
	const validation = await client.callTool({
		name: "validate_project",
		arguments: {},
	});
	expect(validation.content[0]).toMatchObject({
		text: expect.not.stringContaining("line:multiple-selections"),
	});

	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const rejected = await client.callTool({
		name: "replace_item_line",
		arguments: jsonToolInputFn({
			itemUid: "forge",
			revision: after.revision,
			lineUid: selectedUid,
			line: {
				...readLineAuthoringFn(requireConfigItem(after.config, "forge").lines[1]!),
				default: true,
			},
		}),
	});
	expect(rejected.isError).toBe(true);
	expect(rejected.content[0]).toMatchObject({
		text: expect.stringContaining("lines[2].default: Item forge marks both"),
	});
	expect(writeSpy).not.toHaveBeenCalled();
	expect(await readFn()).toEqual(after);
	const editRejected = await client.callTool({
		name: "edit_item",
		arguments: jsonToolInputFn({
			itemUid: "forge",
			revision: after.revision,
			patch: {
				lines: requireConfigItem(after.config, "forge").lines.map((line, index) =>
					index === 1
						? {
								...line,
								default: true,
							}
						: line,
				),
			},
		}),
	});
	expect(editRejected.isError).toBe(true);
	expect(editRejected.content[0]).toMatchObject({
		text: expect.stringContaining("lines[2].default: Item forge marks both"),
	});
	expect(await readFn()).toEqual(after);
});

it("rejects all line writes when another save wins after the MCP snapshot was read", async () => {
	const { repository, notifyFn, readFn, projectId } = await setupFn();
	const snapshot = await readFn();
	const first = requireConfigItem(snapshot.config, "forge").lines[0]!;
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId,
			expectedRevision: snapshot.revision,
			item: {
				...requireConfigItem(snapshot.config, "forge"),
				title: "Concurrent author edit",
			},
		}),
	);
	const winner = await readFn();
	const commands: mutateItemLineFx.Command[] = [
		{
			operation: "create",
			itemUid: "forge",
			revision: snapshot.revision,
			line: {
				...readLineAuthoringFn(first),
			},
		},
		{
			operation: "replace",
			itemUid: "forge",
			revision: snapshot.revision,
			lineUid: first.uid,
			line: {
				...readLineAuthoringFn(first),
				title: "Stale line",
			},
		},
		{
			operation: "delete",
			itemUid: "forge",
			revision: snapshot.revision,
			lineUid: first.uid,
		},
	];
	for (const input of commands) {
		const result = await Effect.runPromise(
			mutateItemLineFx({
				input,
				project: snapshot,
				notifyProjectChangedFn: notifyFn,
			})
				.pipe(Effect.provideService(ProjectRepository, repository))
				.pipe(Effect.result),
		);
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result))
			expect(result.failure).toMatchObject({
				_tag: "EditorProjectRepositoryError",
				reason: "revision-conflict",
				operation: "replace-config",
			});
	}
	expect((await readFn()).config).toEqual(winner.config);
	expect((await readFn()).revision).toBe(winner.revision);
	expect(notifyFn).not.toHaveBeenCalled();
});

it("defaults omitted line weights through create and replace", async () => {
	const { client, readFn } = await setupFn();
	for (const name of [
		"create_item_line",
		"replace_item_line",
	] as const) {
		const before = await readFn();
		const first = requireConfigItem(before.config, "forge").lines[0]!;
		const line = {
			...readLineAuthoringFn(first),
			title: `Weighted ${name}`,
			trigger: "item-termination",
			terminationCause: "expired",
			weight: undefined,
		};
		const result = await client.callTool({
			name,
			arguments: jsonToolInputFn({
				itemUid: "forge",
				revision: before.revision,
				...(name === "replace_item_line"
					? {
							lineUid: first.uid,
						}
					: {}),
				line,
			}),
		});
		expect(result.isError).not.toBe(true);
		const saved = requireConfigItem((await readFn()).config, "forge").lines.find(
			(candidate) => candidate.title === line.title,
		);
		expect(saved).toMatchObject({
			trigger: "item-termination",
			weight: 1,
		});
	}
});
