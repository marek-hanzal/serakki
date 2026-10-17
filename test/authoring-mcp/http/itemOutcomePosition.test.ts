import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { PositionSchema } from "~/item-location/schema/PositionSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";
import { readLineAuthoringFn } from "./support/readLineAuthoringFn";

afterEach(cleanupMcpHarnesses);

const lineFn = (position?: PositionSchema.Type) =>
	LineSchema.parse({
		uid: "produce",
		title: "Produce",
		runtimeMs: 0,
		input: [],
		rules: [],
		outcome: [
			{
				rules: [],
				roll: [
					{
						type: "guaranteed",
						outcome: [
							{
								type: "item",
								itemUid: "water",
								space: 0,
								position,
								quantity: {
									min: 1,
									max: 1,
								},
								rules: [],
							},
						],
					},
				],
			},
		],
	});

const setupFn = async () => {
	const notifyFn = vi.fn();
	const harness = await createMcpHarness(Effect.runPromise, notifyFn);
	const before = await Effect.runPromise(
		harness.repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: editorTestPayload.resources,
			config: {
				...editorTestPayload.config,
				items: {
					water: {
						...editorTestPayload.config.items.water!,
						lines: [
							lineFn(),
						],
					},
				},
			},
		}),
	);
	harness.ownership.setProjectContextFn(before.projectId);
	await Effect.runPromise(harness.ownership.startLocalFx);
	const client = await connectMcpClient(harness.port);
	const readFn = async () => {
		const project = await Effect.runPromise(harness.repository.readProjectFx(before.projectId));
		if (project === null) throw new Error("Missing fixture project.");
		return project;
	};
	return {
		...harness,
		before,
		client,
		notifyFn,
		readFn,
	};
};

it.each([
	"missing-space",
	"random",
] as const)(
	"rejects a positioned %s outcome through MCP without publishing the write",
	async (invalid) => {
		const { before, client, notifyFn, readFn } = await setupFn();
		const line = readLineAuthoringFn(
			lineFn({
				x: 1,
				y: 1,
			}),
		);
		const outcome = line.outcome?.[0]?.roll[0]?.outcome[0];
		if (outcome?.type !== "item") throw new Error("Missing positioned fixture outcome.");
		const rejected = await client.callTool({
			name: "replace_item_line",
			arguments: jsonToolInputFn({
				itemUid: "water",
				revision: before.revision,
				lineUid: "produce",
				line: {
					...line,
					outcome: [
						{
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											...outcome,
											...(invalid === "missing-space"
												? {
														space: undefined,
													}
												: {
														placement: "random",
													}),
										},
									],
								},
							],
						},
					],
				},
			}),
		});
		expect(rejected.isError).toBe(true);
		expect(await readFn()).toEqual(before);
		expect(notifyFn).not.toHaveBeenCalled();
	},
);

it.each([
	"replace_item_line",
	"edit_item",
] as const)(
	"%s preserves complete coordinates and rejects an out-of-bounds write before publication",
	async (name) => {
		const { before, client, notifyFn, readFn } = await setupFn();
		const callFn = (revision: number, position: PositionSchema.Type) => {
			const line = lineFn(position);
			return client.callTool({
				name,
				arguments: jsonToolInputFn(
					name === "replace_item_line"
						? {
								itemUid: "water",
								revision,
								lineUid: line.uid,
								line: readLineAuthoringFn(line),
							}
						: {
								itemUid: "water",
								revision,
								patch: {
									lines: [
										line,
									],
								},
							},
				),
			});
		};
		const position = {
			x: 1,
			y: 1,
		};
		expect((await callFn(before.revision, position)).isError).not.toBe(true);
		const saved = await readFn();
		expect(requireConfigItem(saved.config, "water").lines).toEqual([
			lineFn(position),
		]);
		expect(saved.revision).toBeGreaterThan(before.revision);
		expect(notifyFn).toHaveBeenCalledExactlyOnceWith(before.projectId);
		const canonical = await client.callTool({
			name: "item_read",
			arguments: {
				itemUid: "water",
				format: "json",
			},
		});
		const content = canonical.content[0];
		if (content?.type !== "text") throw new Error("Missing canonical item.");
		expect(JSON.parse(content.text)).toMatchObject({
			revision: saved.revision,
			item: {
				lines: [
					lineFn(position),
				],
			},
		});
		notifyFn.mockClear();
		const rejected = await callFn(saved.revision, {
			x: 2,
			y: 1,
		});
		expect(rejected.isError).toBe(true);
		expect(rejected.content[0]).toMatchObject({
			text: expect.stringContaining("Target X must be below 2 in Space 0"),
		});
		expect(await readFn()).toEqual(saved);
		expect(notifyFn).not.toHaveBeenCalled();
	},
);

it("filesystem admission rejects direct invalid upserts and Template shrink without changing files or its publication", async () => {
	const { before, repository, notifyFn, readFn } = await setupFn();
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: before.projectId,
			expectedRevision: before.revision,
			item: {
				...requireConfigItem(before.config, "water"),
				lines: [
					lineFn({
						x: 1,
						y: 1,
					}),
				],
			},
		}),
	);
	const saved = await readFn();
	await Effect.runPromise(repository.awaitIdleFx);
	const root = await Effect.runPromise(repository.readProjectRootFx(before.projectId));
	if (root === null) throw new Error("Missing project root.");
	const paths = [
		"project.json",
	].map((path) => join(root, path));
	const bytes = await Promise.all(paths.map((path) => readFile(path)));
	const publication = await Effect.runPromise(repository.readProjectSnapshotFx(before.projectId));
	if (publication?.status !== "changed") throw new Error("Missing project publication.");
	const invalidUpsert = await Effect.runPromise(
		repository
			.upsertItemFx({
				projectId: before.projectId,
				expectedRevision: saved.revision,
				item: {
					...requireConfigItem(saved.config, "water"),
					lines: [
						lineFn({
							x: 1,
							y: 2,
						}),
					],
				},
			})
			.pipe(Effect.result),
	);
	expect(invalidUpsert).toMatchObject({
		_tag: "Failure",
		failure: {
			operation: "upsert-item",
			message: expect.stringContaining("Target Y must be below 2"),
		},
	});
	const config = serializeGameConfigFn(saved.config);
	const invalidShrink = await Effect.runPromise(
		repository
			.replaceConfigFx({
				projectId: before.projectId,
				expectedRevision: saved.revision,
				config: {
					...config,
					templates: config.templates!.map((template) => ({
						...template,
						width: 1,
					})),
				},
			})
			.pipe(Effect.result),
	);
	expect(invalidShrink).toMatchObject({
		_tag: "Failure",
		failure: {
			operation: "replace-config",
			message: expect.stringContaining("Target X must be below 1"),
		},
	});
	expect(await readFn()).toEqual(saved);
	await Effect.runPromise(repository.awaitIdleFx);
	expect(await Promise.all(paths.map((path) => readFile(path)))).toEqual(bytes);
	expect(
		await Effect.runPromise(
			repository.readProjectSnapshotFx(before.projectId, publication.token),
		),
	).toEqual({
		status: "unchanged",
		token: publication.token,
	});
	expect(notifyFn).not.toHaveBeenCalled();
});
