import "~test/application-backend/serverfn/mockStartServerFunctions";
import { readFile, stat } from "node:fs/promises";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createHttpEditorResourceFilesFx } from "~/resource-authoring/fx/createHttpEditorResourceFilesFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createProjectApiFixtureFn } from "~test/project-authoring/http/ProjectApi.test/fixture";
import { editorProjectIpcProject } from "~test/electron/editor-project/ipc/support/createEditorProjectIpcRepository";

describe("selected resource HTTP admission", () => {
	it("streams browser audio files to scoped backend sources through canonical import settlement", async () => {
		const fixture = createProjectApiFixtureFn();
		let importedPath = "";
		vi.mocked(fixture.backend.importResourcesFx).mockImplementation((request) =>
			Effect.tryPromise({
				try: async () => {
					expect(request).toMatchObject({
						projectId: "project-\ud800",
						type: "music",
						files: [
							{
								name: "Music.ogg",
							},
						],
					});
					importedPath = request.files[0]!.path;
					expect(await readFile(importedPath)).toEqual(
						Buffer.from([
							0,
							1,
							2,
							3,
						]),
					);
					return {
						project: editorProjectIpcProject,
						resourceUids: [
							"imported",
						],
					};
				},
				catch: (cause) =>
					new ProjectRepositoryError({
						operation: "upsert-resource",
						message: "Import failed.",
						cause,
					}),
			}),
		);
		const files = Effect.runSync(
			createHttpEditorResourceFilesFx.pipe(
				Effect.provideService(BackendConnection, fixture.connection),
			),
		);
		const imported = await Effect.runPromise(
			files.importResourcesFx({
				files: [
					new File(
						[
							Uint8Array.from([
								0,
								1,
								2,
								3,
							]),
						],
						"Music.ogg",
					),
				],
				projectId: "project-\ud800",
				type: "music",
			}),
		);
		expect(imported.project.config.itemById.has("water")).toBe(true);
		expect(imported.resourceUids).toEqual([
			"imported",
		]);
		await expect(stat(importedPath)).rejects.toMatchObject({
			code: "ENOENT",
		});
	});
	it("preserves exact replacement identity and revision while retaining its upload through repository execution", async () => {
		const fixture = createProjectApiFixtureFn();
		let replacementPath = "";
		vi.mocked(fixture.repository.replaceResourceFx).mockImplementation((request) =>
			Effect.tryPromise({
				try: async () => {
					expect(request).toMatchObject({
						projectId: "project-\ud800",
						expectedRevision: 3,
						resourceUid: "image-\udc00",
						resource: {
							uid: "image-\udc00",
							type: "image",
							title: "Updated",
							size: 3,
						},
					});
					if (!("path" in request.resource)) throw new Error("Missing replacement file.");
					replacementPath = request.resource.path;
					expect(await readFile(replacementPath)).toEqual(
						Buffer.from([
							4,
							5,
							6,
						]),
					);
					return editorProjectIpcProject;
				},
				catch: (cause) =>
					new ProjectRepositoryError({
						operation: "replace-resource",
						message: "Replacement failed.",
						cause,
					}),
			}),
		);
		const files = Effect.runSync(
			createHttpEditorResourceFilesFx.pipe(
				Effect.provideService(BackendConnection, fixture.connection),
			),
		);
		await Effect.runPromise(
			files.replaceResourceFx({
				projectId: "project-\ud800",
				resourceUid: "image-\udc00",
				expectedRevision: 3,
				title: "Updated",
				type: "image",
				file: new File(
					[
						Uint8Array.from([
							4,
							5,
							6,
						]),
					],
					"Image.png",
				),
			}),
		);
		await expect(stat(replacementPath)).rejects.toMatchObject({
			code: "ENOENT",
		});
	});
	it("rejects empty uploads before import and releases the shared transfer permit after failure", async () => {
		const fixture = createProjectApiFixtureFn();
		const files = Effect.runSync(
			createHttpEditorResourceFilesFx.pipe(
				Effect.provideService(BackendConnection, fixture.connection),
			),
		);
		const failure = await Effect.runPromise(
			Effect.flip(
				files.importResourcesFx({
					files: [],
					projectId: "project",
					type: "artwork",
				}),
			),
		);
		expect(failure).toMatchObject({
			operation: "upsert-resource",
		});
		expect(fixture.backend.importResourcesFx).not.toHaveBeenCalled();
		expect(
			await Effect.runPromise(
				fixture.backend.sourceTransfers.withPermits(1)(Effect.succeed("settled")),
			),
		).toBe("settled");
	});
	it("rejects malformed import publications before repository state reaches the client", async () => {
		const fixture = createProjectApiFixtureFn();
		const connection = {
			...fixture.connection,
			fetchFn: async () =>
				Response.json({
					type: "success",
					value: {
						project: null,
						resourceUids: [],
					},
				}),
		};
		const files = Effect.runSync(
			createHttpEditorResourceFilesFx.pipe(
				Effect.provideService(BackendConnection, connection),
			),
		);
		const failure = await Effect.runPromise(
			Effect.flip(
				files.importResourcesFx({
					files: [],
					projectId: "project",
					type: "artwork",
				}),
			),
		);
		expect(failure).toMatchObject({
			operation: "upsert-resource",
			message: "The imported artwork response is invalid.",
		});
	});
});
