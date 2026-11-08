import { Effect } from "effect";
import { expect, it } from "vitest";

import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: studioTestPayload.config,
	resources: studioTestPayload.resources,
};

it("accepts exhausted seeds while rejecting Save without changing canonical Project or resource admission", async () => {
	const initial = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(initial.createProjectFx(creation));
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [
				{
					...project,
					updatedAtMs: Number.MAX_SAFE_INTEGER - 1,
					revision: Number.MAX_SAFE_INTEGER - 1,
				},
			],
			resources: initial.readResourcesFn(),
		}),
	);
	const finalCommit = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: Number.MAX_SAFE_INTEGER - 1,
			item: {
				...requireConfigItem(project.config, "water"),
				title: "Final revision",
			},
		}),
	);
	expect(finalCommit.revision).toBe(Number.MAX_SAFE_INTEGER);
	expect(ProjectCommitPayloadSchema.parse(serializeProjectFn(finalCommit)).revision).toBe(
		Number.MAX_SAFE_INTEGER,
	);
	const accepted = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (accepted === null) throw new Error("Exhausted revision must remain readable.");
	const resources = repository.readResourcesFn();
	const seeded = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [
				accepted,
			],
			resources,
		}),
	);
	const rejected = await Effect.runPromise(
		seeded
			.upsertItemFx({
				projectId: accepted.projectId,
				expectedRevision: accepted.revision,
				item: {
					...requireConfigItem(accepted.config, "water"),
					title: "Rejected revision",
				},
			})
			.pipe(Effect.result),
	);
	if (rejected._tag !== "Failure") throw new Error("Expected revision exhaustion.");
	expect(rejected.failure).toBeInstanceOf(ProjectRepositoryError);
	expect(rejected.failure.operation).toBe("upsert-item");
	expect(rejected.failure.cause).toBeUndefined();
	expect(await Effect.runPromise(seeded.readProjectFx(accepted.projectId))).toEqual(accepted);
	expect(seeded.readResourcesFn()).toEqual(resources);
});

it("serializes competing revision writes, drains idle, and detaches the successful commit", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const results = await Effect.runPromise(
		Effect.all(
			[
				"First",
				"Second",
			].map((title) =>
				repository
					.upsertItemFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						item: {
							...requireConfigItem(project.config, "water"),
							title,
						},
					})
					.pipe(Effect.result),
			),
			{
				concurrency: "unbounded",
			},
		),
	);
	expect(results.map((result) => result._tag).sort()).toEqual([
		"Failure",
		"Success",
	]);
	const rejected = results.find((result) => result._tag === "Failure");
	if (rejected?._tag !== "Failure") throw new Error("Expected revision rejection");
	expect(rejected.failure.reason).toBe("revision-conflict");
	const accepted = results.find((result) => result._tag === "Success");
	if (accepted?._tag !== "Success") throw new Error("Expected committed result");
	const committedTitle = requireConfigItem(accepted.success.config, "water").title;
	const committedResources = structuredClone(accepted.success.resources);
	const resource = accepted.success.resources[0];
	if (resource === undefined) throw new Error("Missing committed resource.");
	resource.title = "Corrupted resource";
	if (resource.pack !== undefined) resource.pack.version = "Corrupted pack";
	requireConfigItem(accepted.success.config, "water").title = "Corrupted return";
	await Effect.runPromise(repository.awaitIdleFx);
	const current = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (current === null) throw new Error("Missing project");
	expect(requireConfigItem(current.config, "water").title).toBe(committedTitle);
	expect(current.resources).toEqual(committedResources);
	expect(current.revision).toBeGreaterThan(project.revision);
});

it("rejects global line collisions and changed broken Space references while allowing unrelated unfinished drafts", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const missingSpaceItem = ItemSchema.parse({
		...creation.config.items.water,
		uid: "unfinished",

		production: {
			lines: [
				{
					...createLine({
						uid: "unfinished-line",
						outcome: {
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
													type: "space-reset",
													spaceUid: "not-authored",
												},
											],
										},
									],
								},
							],
						},
					}),
					uid: "unfinished-line",
					runtimeMs: 0,
					ui: "default",
				},
			],
		},
	});
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			config: {
				...creation.config,
				music: {
					playlists: {
						ambient: {
							title: "Ambient",
							tracks: [],
						},
					},
				},
				items: {
					...creation.config.items,
					unfinished: missingSpaceItem,
				},
			},
		}),
	);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					spaces: project.config.spaces.filter(
						({ uid }) => uid !== project.config.start.currentSpaceUid,
					),
				},
			}),
		),
	).rejects.toBeInstanceOf(ProjectRepositoryError);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const withoutPlacedItem = serializeGameConfigFn(project.config);
	delete withoutPlacedItem.items.water;
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: withoutPlacedItem,
			}),
		),
	).rejects.toBeInstanceOf(ProjectRepositoryError);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const first = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...requireConfigItem(project.config, "water"),

				production: {
					lines: [
						{
							...createLine({
								uid: "shared",
								outcome: {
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
															type: "space-reset",
															spaceUid: "initial",
														},
														{
															type: "playlist",
															playlistUid: "ambient",
														},
													],
												},
											],
										},
									],
								},
							}),
							uid: "shared",
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
			},
		}),
	);
	const current = await Effect.runPromise(repository.readProjectFx(project.projectId));
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...requireConfigItem(first.config, "water"),
					uid: "other",
				},
			}),
		),
	).rejects.toThrow("Line UID shared is duplicated across the project.");
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...missingSpaceItem,
					title: "Changed unfinished",
				},
			}),
		),
	).rejects.toThrow("space not-authored does not exist");
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				config: {
					...serializeGameConfigFn(first.config),
					spaces: [],
				},
			}),
		),
	).rejects.toThrow("space initial does not exist");
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				config: {
					...serializeGameConfigFn(first.config),
					music: {
						playlists: {},
					},
				},
			}),
		),
	).rejects.toThrow("playlist ambient does not exist");
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				config: {
					...serializeGameConfigFn(first.config),
					music: {
						...first.config.music,
						playlists: first.config.music?.playlists ?? {},
						defaultPlaylistUid: "missing-default",
					},
				},
			}),
		),
	).rejects.toThrow('["music","defaultPlaylistUid"]');
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toMatchObject({
		revision: first.revision,
	});
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...requireConfigItem(first.config, "water"),
					uid: "bad-playlist",

					production: {
						lines: [
							{
								...createLine({
									uid: "bad-playlist-line",
									outcome: {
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
																type: "playlist",
																playlistUid: "missing",
															},
														],
													},
												],
											},
										],
									},
								}),
								uid: "bad-playlist-line",
								runtimeMs: 0,
								ui: "default",
							},
						],
					},
				},
			}),
		),
	).rejects.toThrow("playlist missing does not exist");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(current);
});

it("applies authoritative force-delete cleanup and note reconciliation in one commit after guarded delete rejects", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Linked item",
			itemUids: [
				"water",
			],
			resourceUids: [
				"hero",
			],
		}),
	);
	await expect(
		Effect.runPromise(
			repository.deleteItemFx({
				projectId: project.projectId,
				itemUid: "water",
				expectedRevision: project.revision,
				force: false,
			}),
		),
	).rejects.toThrow("still referenced");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const deleted = await Effect.runPromise(
		repository.deleteItemFx({
			projectId: project.projectId,
			itemUid: "water",
			expectedRevision: project.revision,
			force: true,
		}),
	);
	expect(deleted.config.itemById.has("water")).toBe(false);
	expect(deleted.config.spaces?.[0]?.board).toEqual([]);
	const updated = (await Effect.runPromise(repository.listNotesFx(project.projectId)))[0];
	expect(updated?.itemUids).toEqual([]);
	expect(updated?.resourceUids).toEqual([
		"hero",
	]);
	expect(updated?.updatedAtMs).toBeGreaterThan(note.updatedAtMs);
});
