import { Effect } from "effect";
import { match } from "ts-pattern";
import { expect, it } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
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
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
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
	"cursor",
] as const)(
	"rejects an invalid root %s reference without publishing memory state",
	async (kind) => {
		const repository = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				projects: [],
			}),
		);
		const project = await Effect.runPromise(
			repository.createProjectFx({
				...studioTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		const resources = repository.readResourcesFn();
		const uid = kind === "music" ? "missing-audio" : "hero";
		const patch = match(kind)
			.with("music", () => ({
				music: {
					playlist: [
						uid,
					],
				},
			}))
			.with("cursor", () => ({
				cursors: {
					"edge-up": {
						artwork: uid,
						hotspotX: 0,
						hotspotY: 0,
					},
				},
			}))
			.with("sfx", () => ({
				sfx: {
					events: {
						"item:moved": uid,
					},
				},
			}))
			.exhaustive();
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
			throw new Error("Invalid root resource reference was saved.");
		expect(rejected.failure.operation).toBe("replace-config");
		expect(rejected.failure.message).toContain(
			match(kind)
				.with("music", () => "music.playlist.0")
				.with("cursor", () => "cursors.edge-up.artwork")
				.with("sfx", () => "sfx.events.item:moved")
				.exhaustive(),
		);
		expect(rejected.failure.message).toContain(
			uid === "hero" ? "but its type is image" : "but does not exist",
		);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
		if (kind === "music") {
			await expect(
				Effect.runPromise(
					repository.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							music: {
								playlist: [],
								playlists: {
									night: {
										title: "Night",
										tracks: [
											"hero",
										],
									},
								},
							},
						},
					}),
				),
			).rejects.toThrow(
				"music.playlists.night.tracks.0: resource hero must be music, but its type is image",
			);
			expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
				project,
			);
		}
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
				...studioTestPayload.config,
				music: {
					playlist: [
						"missing-track",
					],
					playlists: {
						unfinished: {
							title: "Unfinished",
							tracks: [
								"missing-named-track",
							],
						},
					},
				},
				sfx: {
					events: {
						"item:moved": "hero",
					},
				},
			},
			resources: [
				...studioTestPayload.resources,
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
	const named = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: unrelated.revision,
			config: {
				...serializeGameConfigFn(unrelated.config),
				music: {
					playlist: unrelated.config.music?.playlist ?? [],
					playlists: {
						unfinished: {
							title: "Unfinished renamed",
							tracks: [
								"missing-named-track",
							],
						},
						garden: {
							title: "Garden",
							tracks: [
								"track",
							],
						},
					},
				},
			},
		}),
	);
	expect(named.config.music?.playlist).toEqual([
		"missing-track",
	]);
	expect(named.config.music?.playlists?.unfinished).toEqual({
		title: "Unfinished renamed",
		tracks: [
			"missing-named-track",
		],
	});
	const music = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: named.revision,
			config: {
				...serializeGameConfigFn(named.config),
				music: {
					...named.config.music,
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
	expect(music.config.music?.playlists).toEqual(named.config.music?.playlists);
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
