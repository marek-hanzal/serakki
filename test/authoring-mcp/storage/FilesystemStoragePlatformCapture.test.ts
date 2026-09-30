import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, FileSystem, Path } from "effect";
import { OAuthClientInformationFullSchema } from "mcp-oauth-server";
import { expect, it, vi } from "vitest";

import { createFilesystemEditorMcpStorageFx } from "~/authoring-mcp/storage/createFilesystemEditorMcpStorageFx";

it("retains the construction host for MCP disk state and later OAuth callbacks", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-mcp-platform-capture-"));
	try {
		await Effect.runPromise(
			Effect.gen(function* () {
				const nativeFileSystem = yield* FileSystem.FileSystem;
				const nativePath = yield* Path.Path;
				const readA = vi.fn(nativeFileSystem.readFileString);
				const writeA = vi.fn(nativeFileSystem.writeFile);
				const joinA = vi.fn((...paths: string[]) => nativePath.join(...paths));
				const hostA = {
					fileSystem: {
						...nativeFileSystem,
						readFileString: readA,
						writeFile: writeA,
					},
					path: {
						...nativePath,
						join: joinA,
					},
				};
				const readB = vi.fn(nativeFileSystem.readFileString);
				const writeB = vi.fn(nativeFileSystem.writeFile);
				const joinB = vi.fn((...paths: string[]) => nativePath.join(...paths));
				const hostB = {
					fileSystem: {
						...nativeFileSystem,
						readFileString: readB,
						writeFile: writeB,
					},
					path: {
						...nativePath,
						join: joinB,
					},
				};
				const runPromiseFn = <Value, Error>(effect: Effect.Effect<Value, Error>) =>
					Effect.runPromise(
						effect.pipe(
							Effect.provideService(FileSystem.FileSystem, hostB.fileSystem),
							Effect.provideService(Path.Path, hostB.path),
						),
					);
				const storage = yield* createFilesystemEditorMcpStorageFx({
					root,
					runPromiseFn,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, hostA.fileSystem),
					Effect.provideService(Path.Path, hostA.path),
				);
				readA.mockClear();
				writeA.mockClear();
				joinA.mockClear();
				const password = yield* Effect.promise(() => runPromiseFn(storage.ensureSecretFx));
				yield* Effect.promise(() =>
					storage.model.registerClient!(
						OAuthClientInformationFullSchema.parse({
							client_id: "captured-client",
							redirect_uris: [
								"http://127.0.0.1/callback",
							],
						}),
					),
				);
				const reopened = yield* createFilesystemEditorMcpStorageFx({
					root,
					runPromiseFn,
				}).pipe(
					Effect.provideService(FileSystem.FileSystem, hostA.fileSystem),
					Effect.provideService(Path.Path, hostA.path),
				);
				expect(yield* Effect.promise(() => runPromiseFn(reopened.ensureSecretFx))).toBe(
					password,
				);
				expect(
					yield* Effect.promise(async () => reopened.model.getClient("captured-client")),
				).toBeDefined();
				expect(readA).toHaveBeenCalled();
				expect(writeA).toHaveBeenCalled();
				expect(joinA).toHaveBeenCalled();
				expect(readB).not.toHaveBeenCalled();
				expect(writeB).not.toHaveBeenCalled();
				expect(joinB).not.toHaveBeenCalled();
			}).pipe(Effect.provide(NodeServices.layer)),
		);
	} finally {
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
