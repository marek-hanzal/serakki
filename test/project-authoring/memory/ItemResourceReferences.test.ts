import { Effect } from "effect";
import { expect, it } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";

it("rejects Item resource admission in both memory write paths without mutating the canonical project or resource bodies", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		}),
	);
	const resources = repository.readResourcesFn();
	const water = requireConfigItem(project.config, "water");
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
					...water,
					uid: "new-overlay",
					artwork: {
						...water.artwork,
						default: [
							"water",
						],
					},
				},
			}),
		),
	).rejects.toThrow("items.new-overlay.artwork.default.0");
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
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
				},
			}),
		),
	).rejects.toThrow("items.water.artwork.effect.artworkUid");
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					items: {
						water: {
							...water,
							music: "item-water",
						},
					},
				},
			}),
		),
	).rejects.toThrow("resource item-water must be music, but its type is artwork");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(repository.readResourcesFn()).toEqual(resources);
	const repaired = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...water,
				uid: "new-overlay",
			},
		}),
	);
	expect(repaired.revision).toBeGreaterThan(project.revision);
});

it.each([
	"music",
	"sfx",
] as const)(
	"rejects missing and wrong-type root %s references without publishing memory state",
	async (kind) => {
		const repository = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				projects: [],
			}),
		);
		const project = await Effect.runPromise(
			repository.createProjectFx({
				...editorTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		const resources = repository.readResourcesFn();
		for (const uid of [
			"hero",
			"missing-audio",
		]) {
			const patch =
				kind === "music"
					? {
							music: {
								playlist: [
									uid,
								],
							},
						}
					: {
							sfx: {
								events: {
									"item:moved": uid,
								},
							},
						};
			const rejected = await Effect.runPromise(
				repository
					.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							...patch,
						},
					})
					.pipe(Effect.result),
			);
			if (rejected._tag !== "Failure")
				throw new Error("Invalid root audio reference was saved.");
			expect(rejected.failure.operation).toBe("replace-config");
			expect(rejected.failure.message).toContain(
				kind === "music" ? "music.playlist.0" : "sfx.events.item:moved",
			);
			expect(rejected.failure.message).toContain(
				uid === "hero" ? "but its type is image" : "but does not exist",
			);
		}
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
		expect(repository.readResourcesFn()).toEqual(resources);
	},
);

it("preserves unchanged unfinished audio sections while admitting typed repairs and empty clears", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestPayload.config,
				music: {
					playlist: [
						"missing-track",
					],
				},
				sfx: {
					events: {
						"item:moved": "hero",
					},
				},
			},
			resources: [
				...editorTestPayload.resources,
				{
					uid: "track",
					type: "music",
					bytes: createTestOggOpusBytesFn(),
				},
				{
					uid: "effect",
					type: "sfx",
					bytes: createTestOggOpusBytesFn(),
				},
			],
		}),
	);
	const resources = repository.readResourcesFn();
	const unrelated = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				meta: {
					...project.config.meta,
					title: "Keep working",
				},
			},
		}),
	);
	expect(unrelated.config.music).toEqual(project.config.music);
	expect(unrelated.config.sfx).toEqual(project.config.sfx);
	const music = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: unrelated.revision,
			config: {
				...serializeGameConfigFn(unrelated.config),
				music: {
					playlist: [
						"track",
					],
				},
			},
		}),
	);
	expect(music.config.music?.playlist).toEqual([
		"track",
	]);
	expect(music.config.sfx).toEqual(project.config.sfx);
	const sfx = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: music.revision,
			config: {
				...serializeGameConfigFn(music.config),
				sfx: {
					events: {
						"item:moved": "effect",
					},
				},
			},
		}),
	);
	expect(sfx.config.sfx?.events).toEqual({
		"item:moved": "effect",
	});
	const cleared = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: sfx.revision,
			config: {
				...serializeGameConfigFn(sfx.config),
				music: {
					playlist: [],
				},
				sfx: {
					events: {},
				},
			},
		}),
	);
	expect(cleared.config.music?.playlist).toEqual([]);
	expect(cleared.config.sfx?.events).toEqual({});
	expect(repository.readResourcesFn()).toEqual(resources);
});

it("preserves effect-only Artwork until the Item effect is explicitly removed", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const water = editorTestPayload.config.items.water!;
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestPayload.config,
				items: {
					water: {
						...water,
						artwork: {
							...water.artwork,
							effect: {
								artworkUid: "effect-art",
								color: "#FFD080",
								scale: 1.5,
								intensity: 0.7,
								offsetX: 0,
								offsetY: 0,
								blend: "screen",
							},
						},
					},
				},
			},
			resources: [
				...editorTestPayload.resources,
				{
					...editorTestPayload.resources[1]!,
					uid: "effect-art",
				},
			],
		}),
	);
	const resources = repository.readResourcesFn();
	await expect(
		Effect.runPromise(
			repository.deleteResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: "effect-art",
			}),
		),
	).rejects.toThrow("still referenced");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(repository.readResourcesFn()).toEqual(resources);
	const cleared = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: water,
		}),
	);
	const deleted = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: project.projectId,
			expectedRevision: cleared.revision,
			resourceUid: "effect-art",
		}),
	);
	expect(deleted.resources.some(({ uid }) => uid === "effect-art")).toBe(false);
});
