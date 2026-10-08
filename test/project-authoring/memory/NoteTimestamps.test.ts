import { Effect } from "effect";
import { expect, it } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

const dateMaxMs = 8_640_000_000_000_000;

const createSeedsFn = async () => {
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
			resources: [
				...editorTestPayload.resources,
				{
					...editorTestPayload.resources[0]!,
					uid: "spare",
				},
			],
		}),
	);
	return {
		projects: [
			project,
		],
		resources: repository.readResourcesFn(),
	};
};

it("admits the largest readable Note timestamp and rejects larger memory seeds through typed failure", async () => {
	const seeds = await createSeedsFn();
	const note = {
		projectId: seeds.projects[0]!.projectId,
		noteId: "note",
		content: "Preserve",
		itemUids: [],
		resourceUids: [],
		createdAtMs: dateMaxMs,
		updatedAtMs: dateMaxMs,
	};
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			...seeds,
			notes: [
				note,
			],
		}),
	);
	expect(await Effect.runPromise(repository.listNotesFx(note.projectId))).toEqual([
		note,
	]);
	expect(new Date(note.updatedAtMs).toISOString()).toBe("+275760-09-13T00:00:00.000Z");
	for (const timestamps of [
		{
			createdAtMs: dateMaxMs,
			updatedAtMs: dateMaxMs + 1,
		},
		{
			createdAtMs: dateMaxMs + 1,
			updatedAtMs: dateMaxMs + 1,
		},
	]) {
		const result = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				...seeds,
				notes: [
					{
						...note,
						...timestamps,
					},
				],
			}).pipe(Effect.result),
		);
		if (result._tag !== "Failure") throw new Error("Expected Note seed admission failure");
		expect(result.failure).toBeInstanceOf(ProjectRepositoryError);
	}
});

it("advances to the last Note token, then rejects Create, Edit and item/resource unlink without publishing", async () => {
	const seeds = await createSeedsFn();
	const project = seeds.projects[0]!;
	const note = {
		projectId: project.projectId,
		noteId: "note",
		content: "Preserve",
		itemUids: [
			"water",
		],
		resourceUids: [
			"spare",
		],
		createdAtMs: 1,
		updatedAtMs: dateMaxMs - 1,
	};
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			...seeds,
			notes: [
				note,
			],
		}),
	);
	const finalNote = await Effect.runPromise(
		repository.updateNoteFx({
			...note,
			expectedUpdatedAtMs: dateMaxMs - 1,
		}),
	);
	expect(finalNote.updatedAtMs).toBe(dateMaxMs);
	const unchangedLinks = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				meta: {
					...project.config.meta,
					title: "Unchanged links",
				},
			},
		}),
	);
	const published = await Effect.runPromise(repository.readProjectFx(project.projectId));
	const operations: readonly {
		readonly operation: string;
		readonly effect: Effect.Effect<unknown, ProjectRepositoryError>;
	}[] = [
		{
			operation: "create-note",
			effect: repository.createNoteFx({
				projectId: project.projectId,
				content: "Rejected",
				itemUids: [],
				resourceUids: [],
			}),
		},
		{
			operation: "update-note",
			effect: repository.updateNoteFx({
				...finalNote,
				content: "Rejected",
				expectedUpdatedAtMs: dateMaxMs,
			}),
		},
		{
			operation: "delete-item",
			effect: repository.deleteItemFx({
				projectId: project.projectId,
				expectedRevision: unchangedLinks.revision,
				itemUid: "water",
				force: true,
			}),
		},
		{
			operation: "delete-resource",
			effect: repository.deleteResourceFx({
				projectId: project.projectId,
				expectedRevision: unchangedLinks.revision,
				resourceUid: "spare",
			}),
		},
	];
	for (const { operation, effect } of operations) {
		const result = await Effect.runPromise(effect.pipe(Effect.result));
		if (result._tag !== "Failure") throw new Error(`Expected ${operation} freshness rejection`);
		expect(result.failure).toBeInstanceOf(ProjectRepositoryError);
		expect(result.failure.operation).toBe(operation);
		expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
			finalNote,
		]);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			published,
		);
	}
});
