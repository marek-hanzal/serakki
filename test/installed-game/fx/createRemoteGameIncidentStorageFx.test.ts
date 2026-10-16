import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Deferred, Effect, Exit, Option, Scope } from "effect";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeLatestGameIncidentFx } from "~/game-incident/fx/writeLatestGameIncidentFx";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { createRemoteGameIncidentStorageFx } from "~/installed-game/fx/createRemoteGameIncidentStorageFx";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { GameIncidentFiles } from "~shared/GameIncidentMetadata";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const incidentFn = (): GameIncidentWriteSchema.Type => ({
	gameJson: JSON.stringify({
		config: startTestConfig,
		version: "1.0",
		serakki: SerakkiAppVersion,
		contentHash: "a".repeat(64),
	}),
	saveBytes: Uint8Array.of(0, 255, 13),
	text: {
		incident: "Incident report",
		failure: "Original failure",
		history: "Semantic history",
		runtimeState: "Committed runtime",
	},
});

const fileSystemFn = (writeFilesFx: RemoteFileSystem["writeFilesFx"]): RemoteFileSystem => ({
	writeFilesFx,
	readFx: () => Effect.die("Unexpected read."),
	writeFx: () => Effect.die("Unexpected individual write."),
	removeFx: () => Effect.die("Unexpected remove."),
	readFilesFx: () => Effect.die("Unexpected reads."),
	removeFilesFx: () => Effect.die("Unexpected removes."),
	listFx: () => Effect.die("Unexpected list."),
	statFx: () => Effect.die("Unexpected stat."),
	urlFx: () => Effect.die("Unexpected URL."),
});

afterEach(() => vi.restoreAllMocks());

describe("remote game incident files", () => {
	it("writes the exact desktop report files and opaque save bytes without an envelope", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-remote-incident-"));
		const scope = Effect.runSync(Scope.make());
		const files = new Map<string, Uint8Array>();
		const completed = Effect.runSync(Deferred.make<void>());
		const incident = incidentFn();
		try {
			const storage = Effect.runSync(
				createRemoteGameIncidentStorageFx({
					fileSystem: fileSystemFn((writes) =>
						Effect.gen(function* () {
							for (const { path, bytes } of writes) files.set(path, bytes.slice());
							yield* Deferred.succeed(completed, undefined);
						}),
					),
				}).pipe(Effect.provideService(Scope.Scope, scope)),
			);
			Effect.runSync(storage.writeFx(incident));
			await Effect.runPromise(Deferred.await(completed));
			await Effect.runPromise(
				writeLatestGameIncidentFx({
					incidentsRoot: root,
					incident,
				}).pipe(Effect.provide(NodeServices.layer)),
			);
			const directory = join(root, GameIncidentFiles.directory);
			const nativeFiles = await readdir(directory);
			expect(files.size).toBe(nativeFiles.length);
			for (const name of nativeFiles) {
				expect(files.get(`game/incidents/${GameIncidentFiles.directory}/${name}`)).toEqual(
					new Uint8Array(await readFile(join(directory, name))),
				);
			}
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});

	it("keeps a pending upload outside the original failure and cancels it with its owning scope", async () => {
		const scope = Effect.runSync(Scope.make());
		const entered = Effect.runSync(Deferred.make<void>());
		const cancelled = Effect.runSync(Deferred.make<void>());
		const incident = incidentFn();
		const productFailure = new Error("Original product failure");
		let captured: readonly RemoteFileSystem.FileWrite[] = [];
		const storage = Effect.runSync(
			createRemoteGameIncidentStorageFx({
				fileSystem: fileSystemFn((files) =>
					Effect.gen(function* () {
						captured = files;
						yield* Deferred.succeed(entered, undefined);
						yield* Effect.never;
					}).pipe(Effect.ensuring(Deferred.succeed(cancelled, undefined))),
				),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
		const exit = Effect.runSyncExit(
			Effect.fail(productFailure).pipe(Effect.ensuring(storage.writeFx(incident))),
		);
		if (Exit.isSuccess(exit)) throw new Error("Expected original failure.");
		expect(Cause.hasDies(exit.cause)).toBe(false);
		expect(Cause.findErrorOption(exit.cause)).toEqual(Option.some(productFailure));
		await Effect.runPromise(Deferred.await(entered));
		incident.saveBytes.fill(9);
		expect(captured.find(({ path }) => path.endsWith("/save.serasave"))?.bytes).toEqual(
			Uint8Array.of(0, 255, 13),
		);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(Option.isSome(await Effect.runPromise(Deferred.poll(cancelled)))).toBe(true);
		expect(warning).not.toHaveBeenCalled();
	});

	it("isolates rejected uploads from the game's original failure", async () => {
		const scope = Effect.runSync(Scope.make());
		const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
		try {
			const storage = Effect.runSync(
				createRemoteGameIncidentStorageFx({
					fileSystem: fileSystemFn(() => Effect.fail(new Error("Upload rejected."))),
				}).pipe(Effect.provideService(Scope.Scope, scope)),
			);
			const productFailure = new Error("Original product failure");
			const exit = Effect.runSyncExit(
				Effect.fail(productFailure).pipe(Effect.ensuring(storage.writeFx(incidentFn()))),
			);
			if (Exit.isSuccess(exit)) throw new Error("Expected original failure.");
			expect(Cause.findErrorOption(exit.cause)).toEqual(Option.some(productFailure));
			expect(Cause.hasDies(exit.cause)).toBe(false);
			expect(warning).toHaveBeenCalledOnce();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});
});
