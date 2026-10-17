import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createProjectPathsFx } from "~/project-authoring/filesystem/createProjectPathsFx";
import { readProjectNotesFx } from "~/project-authoring/filesystem/fx/readProjectNotesFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	createRepositoryFx,
	createStorageFn,
} from "./createRemoteProjectRepositoryFx.test/storage";

const noteBody = {
	content: "Fresh portable note",
	createdAtMs: 1,
	updatedAtMs: 2,
};
const encodeFn = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const createFixtureFn = async () => {
	const storage = createStorageFn();
	const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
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
	const marker = [
		...storage.files.keys(),
	].find((path) => path.endsWith("/project.json"));
	if (marker === undefined) throw new Error("Missing project marker.");
	return {
		...storage,
		repository,
		project,
		root: marker.slice(0, -"project.json".length),
	};
};

it("lists fresh Notes through bounded project admission and note reads without loading Items or resources", async () => {
	const fixture = await createFixtureFn();
	const { fileSystem, project, root } = fixture;
	const noteId = "Exact/\ud800";
	const notePath = `${root}notes/${encodeGameProjectFileStemFn(noteId)}.json`;
	await Effect.runPromise(fileSystem.writeFx(notePath, encodeFn(noteBody)));
	const listFn = vi.spyOn(fileSystem, "listFx");
	const batchFn = vi.spyOn(fileSystem, "readFilesFx");
	const readFn = vi.spyOn(fileSystem, "readFx");
	const repository = await Effect.runPromise(
		createRepositoryFx({
			...fileSystem,
			listFx: (path) => Effect.suspend(() => listFn(path)),
		}),
	);
	const readNotesFx = repository.listNotesFx(project.projectId);
	const expected = {
		...noteBody,
		noteId,
		projectId: project.projectId,
		itemUids: [],
		resourceUids: [],
	};
	expect(await Effect.runPromise(readNotesFx)).toEqual([
		expected,
	]);
	expect(listFn.mock.calls.map(([path]) => path)).toEqual([
		"editor/projects/",
		`${root}notes/`,
	]);
	expect(batchFn.mock.calls.map(([paths]) => paths)).toEqual([
		[
			`${root}game.json`,
		],
		[
			`${root}project.json`,
			notePath,
		],
	]);
	expect(readFn.mock.calls.map(([path]) => path)).toEqual([
		`${root}game.json`,
		`${root}project.json`,
		notePath,
	]);
	// Broken unrelated source must not turn a narrow Notes read into project compilation.
	const itemPath = [
		...fixture.files.keys(),
	].find((path) => path.startsWith(`${root}items/`));
	if (itemPath === undefined) throw new Error("Missing Item fixture.");
	await Effect.runPromise(fileSystem.writeFx(itemPath, encodeFn("invalid Item")));
	await Effect.runPromise(
		fileSystem.writeFx(
			notePath,
			encodeFn({
				...noteBody,
				content: "External edit",
				updatedAtMs: 3,
			}),
		),
	);
	expect(await Effect.runPromise(readNotesFx)).toEqual([
		{
			...expected,
			content: "External edit",
			updatedAtMs: 3,
		},
	]);
	await Effect.runPromise(fileSystem.removeFx(notePath));
	expect(await Effect.runPromise(readNotesFx)).toEqual([]);
});

it("keeps missing, duplicate and incompatible project admission on the narrow Notes path", async () => {
	const { repository, fileSystem, project, root } = await createFixtureFn();
	await expect(Effect.runPromise(repository.listNotesFx("absent"))).rejects.toMatchObject({
		operation: "list-notes",
	});
	const game = await Effect.runPromise(fileSystem.readFx(`${root}game.json`));
	if (game === null) throw new Error("Missing game fixture.");
	await Effect.runPromise(
		fileSystem.writeFx(
			"editor/projects/duplicate/project.json",
			encodeFn({
				serakki: SerakkiAppVersion,
				revision: 0,
			}),
		),
	);
	await Effect.runPromise(fileSystem.writeFx("editor/projects/duplicate/game.json", game));
	await expect(
		Effect.runPromise(repository.listNotesFx(project.projectId)),
	).rejects.toMatchObject({
		operation: "list-notes",
		cause: expect.objectContaining({
			message: expect.stringContaining("duplicate"),
		}),
	});
	await Effect.runPromise(fileSystem.removeFx("editor/projects/duplicate/project.json"));
	const incompatibleVersion = `${Number(SerakkiAppVersion.split(".")[0]) + 1}.0.0`;
	await Effect.runPromise(
		fileSystem.writeFx(
			`${root}project.json`,
			encodeFn({
				serakki: incompatibleVersion,
				revision: 0,
			}),
		),
	);
	await expect(
		Effect.runPromise(repository.listNotesFx(project.projectId)),
	).rejects.toMatchObject({
		operation: "list-notes",
	});
});

it.each([
	{
		name: "noncanonical filename",
		file: "Note.json",
		source: JSON.stringify(noteBody),
	},
	{
		name: "invalid JSON",
		file: "note.json",
		source: "not-json",
	},
	{
		name: "foreign body identity",
		file: "note.json",
		source: JSON.stringify({
			...noteBody,
			projectId: "foreign",
		}),
	},
])(
	"rejects $name through both desktop admission and cloud Notes readers",
	async ({ file, source }) => {
		const { repository, fileSystem, project, root } = await createFixtureFn();
		const desktopRoot = await mkdtemp(join(tmpdir(), "serakki-portable-note-"));
		try {
			await mkdir(join(desktopRoot, "notes"));
			await writeFile(join(desktopRoot, "notes", file), source);
			await Effect.runPromise(
				fileSystem.writeFx(`${root}notes/${file}`, new TextEncoder().encode(source)),
			);
			const desktopReadFx = Effect.gen(function* () {
				const paths = yield* createProjectPathsFx(desktopRoot);
				return yield* readProjectNotesFx({
					paths,
					projectId: project.projectId,
				});
			}).pipe(Effect.provide(NodeServices.layer));
			await expect(Effect.runPromise(desktopReadFx)).rejects.toThrow();
			await expect(
				Effect.runPromise(repository.listNotesFx(project.projectId)),
			).rejects.toMatchObject({
				operation: "list-notes",
			});
			await expect(
				Effect.runPromise(repository.readProjectFx(project.projectId)),
			).rejects.toMatchObject({
				operation: "read-project",
			});
		} finally {
			await rm(desktopRoot, {
				recursive: true,
				force: true,
			});
		}
	},
);
