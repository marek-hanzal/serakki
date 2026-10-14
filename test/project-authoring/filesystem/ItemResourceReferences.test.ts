import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-item-resource-references-");
});
afterEach(async () => harness.close());

it("rejects missing or wrong-type Item and root audio references before any files publish", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Project root missing.");
	const water = requireConfigItem(project.config, "water");
	const files = [
		"game.json",
		"project.json",
		"items/water.json",
	];
	const before = await Promise.all(files.map((file) => readFile(join(root, file))));
	const itemNames = await readdir(join(root, "items"));
	const candidates = [
		{
			item: ItemSchema.parse({
				...water,
				uid: "new-overlay",
				artwork: {
					...water.artwork,
					default: [
						"item-water",
						"water",
					],
				},
			}),
			path: "items.new-overlay.artwork.default.1",
			message: "resource water must be artwork, but does not exist",
		},
		{
			item: ItemSchema.parse({
				...water,
				artwork: {
					...water.artwork,
					effect: {
						artworkUid: "missing-effect",
						color: "#FFD080",
						scale: 1.5,
						intensity: 0.7,
						offsetX: 0,
						offsetY: 0,
						blend: "screen",
					},
				},
			}),
			path: "items.water.artwork.effect.artworkUid",
			message: "resource missing-effect must be artwork, but does not exist",
		},
		{
			item: ItemSchema.parse({
				...water,
				artwork: {
					...water.artwork,
					effect: {
						artworkUid: "hero",
						color: "#FFD080",
						scale: 1.5,
						intensity: 0.7,
						offsetX: 0,
						offsetY: 0,
						blend: "screen",
					},
				},
			}),
			path: "items.water.artwork.effect.artworkUid",
			message: "resource hero must be artwork, but its type is image",
		},
		{
			item: ItemSchema.parse({
				...water,
				lines: [
					{
						...createLine({}),
						artwork: "hero",
					},
				],
			}),
			path: "items.water.lines.0.artwork",
			message: "resource hero must be artwork, but its type is image",
		},
		{
			item: ItemSchema.parse({
				...water,
				music: "missing-track",
			}),
			path: "items.water.music",
			message: "resource missing-track must be music, but does not exist",
		},
	];
	for (const { item, path, message } of candidates) {
		const rejected = await Effect.runPromise(
			repository
				.upsertItemFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					item,
				})
				.pipe(Effect.result),
		);
		if (rejected._tag !== "Failure") throw new Error("Invalid resource reference was saved.");
		expect(rejected.failure.operation).toBe("upsert-item");
		expect(rejected.failure.message).toContain(path);
		expect(rejected.failure.message).toContain(message);
		await expect(
			Effect.runPromise(
				repository.replaceConfigFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: {
						...serializeGameConfigFn(project.config),
						items: {
							...Object.fromEntries(project.config.itemById),
							water: {
								...water,
								title: "Must not publish with the invalid batch",
							},
							[item.uid]: item,
						},
					},
				}),
			),
		).rejects.toThrow(path);
	}
	for (const uid of [
		"hero",
		"missing-audio",
	])
		for (const { patch, path } of [
			{
				patch: {
					music: {
						playlist: [
							uid,
						],
					},
				},
				path: "music.playlist.0",
			},
			{
				patch: {
					sfx: {
						events: {
							"item:moved": uid,
						},
					},
				},
				path: "sfx.events.item:moved",
			},
		])
			await expect(
				Effect.runPromise(
					repository.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							...patch,
						},
					}),
				),
			).rejects.toThrow(path);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(await Promise.all(files.map((file) => readFile(join(root, file))))).toEqual(before);
	expect(await readdir(join(root, "items"))).toEqual(itemNames);
	await harness.closeRepository(repository);
	const reopened = await harness.openRepository();
	expect(await Effect.runPromise(reopened.readProjectFx(project.projectId))).toEqual(project);
	const repaired = await Effect.runPromise(
		reopened.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...candidates[0]!.item,
				artwork: water.artwork,
			},
		}),
	);
	expect(repaired.revision).toBeGreaterThan(project.revision);
});

it("allows an unrelated edit in an unfinished project and allows repairing its broken resource reference", async () => {
	const repository = await harness.openRepository();
	const unfinished = ItemSchema.parse({
		...editorTestPayload.config.items.water,
		uid: "unfinished",
		artwork: {
			scale: 1,
			default: [
				"not-imported-yet",
			],
		},
	});
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: editorTestPayload.resources,
			config: {
				...editorTestPayload.config,
				music: {
					playlist: [
						"not-imported-yet",
					],
				},
				sfx: {
					events: {
						"item:moved": "hero",
					},
				},
				items: {
					...editorTestPayload.config.items,
					unfinished,
				},
			},
		}),
	);
	const edited = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				items: {
					...Object.fromEntries(project.config.itemById),
					water: {
						...requireConfigItem(project.config, "water"),
						title: "Fresh water",
					},
				},
			},
		}),
	);
	expect(edited.config.itemById.get("unfinished")).toEqual(unfinished);
	expect(edited.config.music).toEqual(project.config.music);
	expect(edited.config.sfx).toEqual(project.config.sfx);
	const repaired = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: edited.revision,
			item: {
				...unfinished,
				artwork: {
					scale: 1,
					default: [
						"item-water",
					],
				},
			},
		}),
	);
	expect(repaired.config.itemById.get("unfinished")?.artwork.default).toEqual([
		"item-water",
	]);
});
