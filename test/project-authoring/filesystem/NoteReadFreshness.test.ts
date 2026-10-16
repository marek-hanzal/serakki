import * as NodeServices from "@effect/platform-node/NodeServices";
import { dirname, join } from "node:path";
import { Deferred, Effect, Fiber, FileSystem } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-note-read-freshness-");
});

afterEach(async () => harness.close());

it("reads the settled canonical Notes after waiting behind a pending filesystem mutation", async () => {
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
	);
	const writeStarted = Effect.runSync(Deferred.make<void>());
	const finishWrite = Effect.runSync(Deferred.make<void>());
	let noteDirectory: string | undefined;
	const repository = await harness.openRepository({
		...native,
		writeFile: (path, bytes, options) =>
			Effect.gen(function* () {
				if (dirname(path) === noteDirectory) {
					yield* Deferred.succeed(writeStarted, undefined);
					yield* Deferred.await(finishWrite);
				}
				return yield* native.writeFile(path, bytes, options);
			}),
	});
	const project = await harness.createProject(repository);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Expected the managed project root.");
	noteDirectory = join(root, "notes");
	const writing = Effect.runFork(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Published after the reader was queued",
			itemUids: [],
			resourceUids: [],
		}),
	);
	try {
		await Effect.runPromise(Deferred.await(writeStarted));
		const reading = Effect.runFork(repository.listNotesFx(project.projectId));
		expect(reading.pollUnsafe()).toBeUndefined();
		Effect.runSync(Deferred.succeed(finishWrite, undefined));
		const note = await Effect.runPromise(Fiber.join(writing));
		expect(await Effect.runPromise(Fiber.join(reading))).toEqual([
			note,
		]);
	} finally {
		Effect.runSync(Deferred.succeed(finishWrite, undefined));
		await Effect.runPromise(Fiber.await(writing));
	}
});

it("rereads canonical Notes on each execution of the same list program", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const readNotesFx = repository.listNotesFx(project.projectId);
	expect(await Effect.runPromise(readNotesFx)).toEqual([]);
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Created between reader executions",
			itemUids: [],
			resourceUids: [],
		}),
	);
	expect(await Effect.runPromise(readNotesFx)).toEqual([
		note,
	]);
	await Effect.runPromise(
		repository.deleteNoteFx({
			projectId: project.projectId,
			noteId: note.noteId,
			expectedUpdatedAtMs: note.updatedAtMs,
		}),
	);
	expect(await Effect.runPromise(readNotesFx)).toEqual([]);
});
