import * as NodeServices from "@effect/platform-node/NodeServices";
import { join } from "node:path";
import { Deferred, Effect, FileSystem } from "effect";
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

it("publishes canonical Notes before the background filesystem write settles", async () => {
	const native = await Effect.runPromise(
		FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
	);
	const started = Effect.runSync(Deferred.make<void>());
	const finish = Effect.runSync(Deferred.make<void>());
	let target: string | undefined;
	const repository = await harness.openRepository({
		...native,
		writeFile: (path, bytes, options) =>
			Effect.gen(function* () {
				if (path === target) {
					yield* Deferred.succeed(started, undefined);
					yield* Deferred.await(finish);
				}
				return yield* native.writeFile(path, bytes, options);
			}),
	});
	const project = await harness.createProject(repository);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Expected managed project root.");
	target = join(root, "project.json.pending");
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Accepted before durable storage",
			itemUids: [],
			resourceUids: [],
		}),
	);
	try {
		await Effect.runPromise(Deferred.await(started));
		expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
			note,
		]);
	} finally {
		Effect.runSync(Deferred.succeed(finish, undefined));
		await Effect.runPromise(repository.awaitIdleFx);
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
