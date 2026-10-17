import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, FileSystem } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

const dateMaxMs = 8_640_000_000_000_000;
let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-note-timestamps-");
});
afterEach(async () => harness.close());

it("rejects unreadable Note dates on Refresh and reopening, while retaining the readable maximum", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing project root");
	const target = join(root, "project.json");
	const source = JSON.parse(await readFile(target, "utf8"));
	const writeNoteFn = (timestamp: number) =>
		writeFile(
			target,
			JSON.stringify({
				...source,
				notes: {
					note: {
						content: "Portable Note",
						createdAtMs: timestamp,
						updatedAtMs: timestamp,
					},
				},
			}),
		);
	await writeNoteFn(dateMaxMs + 1);
	const refresh = await Effect.runPromise(
		repository.refreshProjectFx(project.projectId).pipe(Effect.result),
	);
	if (refresh._tag !== "Failure") throw new Error("Expected Note admission failure");
	expect(refresh.failure).toBeInstanceOf(ProjectRepositoryError);
	expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([]);
	await harness.closeRepository(repository);
	const reopened = await harness.openRepository();
	expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
		expect.objectContaining({
			type: "invalid",
			validationError: expect.stringContaining(target),
		}),
	]);
	await writeNoteFn(dateMaxMs);
	expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
		expect.objectContaining({
			type: "valid",
		}),
	]);
	const notes = await Effect.runPromise(reopened.listNotesFx(project.projectId));
	expect(notes[0]).toMatchObject({
		createdAtMs: dateMaxMs,
		updatedAtMs: dateMaxMs,
	});
	expect(new Date(notes[0]!.updatedAtMs).toISOString()).toBe("+275760-09-13T00:00:00.000Z");
});

it("rejects exhausted Create, Edit and item/resource unlink freshness before any filesystem write or publication", async () => {
	const nativeFileSystem = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
	);
	const writeFn = vi.fn(nativeFileSystem.writeFile);
	const writeStringFn = vi.fn(nativeFileSystem.writeFileString);
	const removeFn = vi.fn(nativeFileSystem.remove);
	const repository = await harness.openRepository({
		...nativeFileSystem,
		writeFile: writeFn,
		writeFileString: writeStringFn,
		remove: removeFn,
	});
	const created = await harness.createProject(repository);
	const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
	if (root === null) throw new Error("Missing project root");
	const hero = created.resources.find(({ uid }) => uid === "hero");
	if (hero === undefined) throw new Error("Missing Hero fixture");
	const project = await Effect.runPromise(
		repository.upsertResourceFilesFx({
			projectId: created.projectId,
			resources: [
				{
					uid: "spare",
					title: "Spare",
					type: "image",
					size: hero.size,
					path: join(root, "image", "hero.avif"),
				},
			],
		}),
	);
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Preserve links",
			itemUids: [
				"water",
			],
			resourceUids: [
				"spare",
			],
		}),
	);
	await Effect.runPromise(repository.awaitIdleFx);
	const target = join(root, "project.json");
	const source = JSON.parse(await readFile(target, "utf8"));
	const body = {
		content: note.content,
		itemUids: note.itemUids,
		resourceUids: note.resourceUids,
		createdAtMs: 1,
		updatedAtMs: dateMaxMs - 1,
	};
	await writeFile(
		target,
		JSON.stringify({
			...source,
			notes: {
				[note.noteId]: body,
			},
		}),
	);
	await Effect.runPromise(repository.refreshProjectFx(project.projectId));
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
	await Effect.runPromise(repository.awaitIdleFx);
	const bytes = await readFile(target);
	writeFn.mockClear();
	writeStringFn.mockClear();
	removeFn.mockClear();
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
	expect(writeFn).not.toHaveBeenCalled();
	expect(writeStringFn).not.toHaveBeenCalled();
	expect(removeFn).not.toHaveBeenCalled();
	expect(await readFile(target)).toEqual(bytes);
});
