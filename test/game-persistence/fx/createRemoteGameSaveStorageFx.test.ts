import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Clock, Deferred, Effect, Exit, Option } from "effect";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";
import { createRemoteGameSaveStorageFx } from "~/game-persistence/fx/createRemoteGameSaveStorageFx";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";

const createFilesFn = () => {
	const files = new Map<
		string,
		{
			bytes: Uint8Array;
			modifiedAtMs: number;
		}
	>();
	const rejected = new Set<string>();
	const fileSystem: RemoteFileSystem = {
		readFilesFx: (paths) =>
			Effect.forEach(paths, (path) =>
				fileSystem.readFx(path).pipe(
					Effect.result,
					Effect.map(
						(bytes) =>
							[
								path,
								bytes,
							] as const,
					),
				),
			).pipe(Effect.map((entries) => new Map(entries))),
		writeFilesFx: (files) =>
			Effect.forEach(files, ({ path, bytes, contentType }) =>
				fileSystem.writeFx(path, bytes, contentType),
			).pipe(Effect.asVoid),
		removeFilesFx: (paths) =>
			Effect.forEach(paths, (path) => fileSystem.removeFx(path)).pipe(Effect.asVoid),
		readFx: (path) => Effect.sync(() => files.get(path)?.bytes.slice() ?? null),
		writeFx: (path, bytes) =>
			Effect.gen(function* () {
				if (rejected.has(path)) return yield* Effect.fail(new Error("Upload rejected."));
				files.set(path, {
					bytes: Uint8Array.from(bytes),
					modifiedAtMs: yield* Clock.currentTimeMillis,
				});
			}),
		removeFx: (path) =>
			Effect.sync(() => {
				files.delete(path);
			}),
		statFx: (path) =>
			Effect.sync(() => {
				const file = files.get(path);
				return file
					? {
							size: file.bytes.byteLength,
							modifiedAtMs: file.modifiedAtMs,
						}
					: null;
			}),
		listFx: (prefix) =>
			Effect.sync(() =>
				Array.from(files)
					.filter(([path]) => path.startsWith(prefix))
					.map(([path, file]) => ({
						path,
						size: file.bytes.byteLength,
						modifiedAtMs: file.modifiedAtMs,
					})),
			),
		urlFx: () => Effect.die("Unexpected URL."),
	};
	return {
		files,
		rejected,
		fileSystem,
	};
};

const atFx = <A, E>(nowMs: number, effect: Effect.Effect<A, E>) =>
	Effect.gen(function* () {
		const clock = yield* Clock.Clock;
		return yield* effect.pipe(
			Effect.provideService(Clock.Clock, {
				...clock,
				currentTimeMillis: Effect.succeed(nowMs),
				currentTimeMillisUnsafe: () => nowMs,
			}),
		);
	});

describe("remote game save files", () => {
	it("reads all save timestamps with one package inventory and admits only exact slot files", async () => {
		const storage = createFilesFn();
		for (const [path, modifiedAtMs] of [
			[
				"game/saves/exact/manual.serasave",
				12,
			],
			[
				"game/saves/exact/current.serasave",
				34,
			],
			[
				"game/saves/exact/nested/5-min.serasave",
				56,
			],
			[
				"game/saves/exact/30-min.serasave.backup",
				78,
			],
			[
				"game/saves/exact-other/4-hour.serasave",
				90,
			],
		] as const)
			storage.files.set(path, {
				bytes: Uint8Array.of(1),
				modifiedAtMs,
			});
		const listFx = vi.fn(storage.fileSystem.listFx);
		const saves = await Effect.runPromise(
			createRemoteGameSaveStorageFx({
				fileSystem: {
					...storage.fileSystem,
					listFx,
					statFx: () => Effect.die("Timestamp lookup must use the package inventory."),
				},
			}),
		);
		expect(
			await Effect.runPromise(
				saves.listFx({
					packageId: "exact",
				}),
			),
		).toEqual([
			{
				slot: "current",
				savedAt: 34,
			},
			{
				slot: "manual",
				savedAt: 12,
			},
			{
				slot: "5-min",
				savedAt: null,
			},
			{
				slot: "30-min",
				savedAt: null,
			},
			{
				slot: "4-hour",
				savedAt: null,
			},
		]);
		expect(listFx).toHaveBeenCalledExactlyOnceWith("game/saves/exact/");
	});

	it("downloads into the desktop save tree without conversion and preserves exact package isolation", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-remote-saves-"));
		const storage = createFilesFn();
		const exact = {
			packageId: "game/\u0000\ud800",
		};
		const distinct = {
			packageId: "game/\u0000\ufffd",
		};
		const bytes = Uint8Array.of(0, 255, 10, 128);
		try {
			const saves = await Effect.runPromise(createRemoteGameSaveStorageFx(storage));
			await Effect.runPromise(saves.writeFx(exact, bytes));
			await Effect.runPromise(saves.writeFx(distinct, Uint8Array.of(8)));
			for (const [path, file] of storage.files) {
				await mkdir(dirname(join(root, path)), {
					recursive: true,
				});
				await writeFile(join(root, path), file.bytes);
			}
			const desktop = await Effect.runPromise(
				createFilesystemGameSaveFilesFx({
					root: join(root, "game/saves"),
				}).pipe(Effect.provide(NodeServices.layer)),
			);
			expect(await Effect.runPromise(desktop.readFx(exact))).toEqual(bytes);
			expect(await Effect.runPromise(desktop.readFx(distinct))).toEqual(Uint8Array.of(8));
			await Effect.runPromise(desktop.writeFx(exact, Uint8Array.of(7, 0), "manual"));
			const manualPath = `game/saves/${encodeGameProjectFileStemFn(exact.packageId)}/manual.serasave`;
			await Effect.runPromise(
				storage.fileSystem.writeFx(manualPath, await readFile(join(root, manualPath))),
			);
			const fresh = await Effect.runPromise(createRemoteGameSaveStorageFx(storage));
			expect(await Effect.runPromise(fresh.readFx(exact, "manual"))).toEqual(
				Uint8Array.of(7, 0),
			);
			await Effect.runPromise(fresh.clearFx(exact));
			expect(await Effect.runPromise(fresh.readFx(exact))).toBeNull();
			expect(await Effect.runPromise(fresh.readFx(distinct))).toEqual(Uint8Array.of(8));
		} finally {
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});

	it("commits current before one fresh inventory and batches only exact due checkpoints", async () => {
		const storage = createFilesFn();
		const directory = "game/saves/batched/";
		const bytes = Uint8Array.of(3, 2, 1);
		const nowMs = 1_000_000;
		for (const file of [
			"30-min.serasave",
			"nested/5-min.serasave",
			"4-hour.serasave.backup",
		])
			storage.files.set(`${directory}${file}`, {
				bytes: Uint8Array.of(9),
				modifiedAtMs: nowMs - 1,
			});
		const listFx = vi.fn((prefix: string) =>
			Effect.sync(() => {
				expect(storage.files.get(`${directory}current.serasave`)?.bytes).toEqual(bytes);
			}).pipe(Effect.andThen(storage.fileSystem.listFx(prefix))),
		);
		const writeFilesFx = vi.fn(storage.fileSystem.writeFilesFx);
		const saves = await Effect.runPromise(
			createRemoteGameSaveStorageFx({
				fileSystem: {
					...storage.fileSystem,
					listFx,
					writeFilesFx,
					statFx: () =>
						Effect.die("Checkpoint lookup must use one fresh package inventory."),
				},
			}),
		);
		const key = {
			packageId: "batched",
		};
		await Effect.runPromise(atFx(nowMs, saves.writeFx(key, bytes)));
		expect(listFx).toHaveBeenCalledExactlyOnceWith(directory);
		expect(writeFilesFx).toHaveBeenCalledExactlyOnceWith([
			{
				path: `${directory}5-min.serasave`,
				bytes,
				contentType: "application/octet-stream",
			},
			{
				path: `${directory}4-hour.serasave`,
				bytes,
				contentType: "application/octet-stream",
			},
		]);
		await Effect.runPromise(atFx(nowMs + 1, saves.writeFx(key, bytes)));
		expect(listFx).toHaveBeenCalledTimes(2);
		expect(writeFilesFx).toHaveBeenCalledOnce();
		await Effect.runPromise(saves.writeFx(key, Uint8Array.of(4), "manual"));
		await Effect.runPromise(saves.restoreFx(key, Uint8Array.of(5)));
		expect(listFx).toHaveBeenCalledTimes(2);
		expect(writeFilesFx).toHaveBeenCalledOnce();
	});

	it.each([
		"current",
		"inventory",
	] as const)("does not start checkpoints when %s fails", async (phase) => {
		const storage = createFilesFn();
		const key = {
			packageId: "failed",
		};
		const currentPath = "game/saves/failed/current.serasave";
		if (phase === "current") storage.rejected.add(currentPath);
		const listFx = vi.fn(() => Effect.fail(new Error("Inventory unavailable.")));
		const writeFilesFx = vi.fn(storage.fileSystem.writeFilesFx);
		const saves = await Effect.runPromise(
			createRemoteGameSaveStorageFx({
				fileSystem: {
					...storage.fileSystem,
					listFx,
					writeFilesFx,
				},
			}),
		);
		const bytes = Uint8Array.of(7);
		await expect(Effect.runPromise(saves.writeFx(key, bytes))).rejects.toMatchObject({
			_tag: "GameSaveStorageError",
			operation: "write",
		});
		expect(listFx).toHaveBeenCalledTimes(phase === "current" ? 0 : 1);
		expect(storage.files.get(currentPath)?.bytes).toEqual(
			phase === "current" ? undefined : bytes,
		);
		expect(writeFilesFx).not.toHaveBeenCalled();
	});

	it("keeps checkpoint cadence across fresh capabilities and retries a failed due checkpoint", async () => {
		const storage = createFilesFn();
		const key = {
			packageId: "cadence",
		};
		let saves = await Effect.runPromise(createRemoteGameSaveStorageFx(storage));
		await Effect.runPromise(atFx(1000, saves.writeFx(key, Uint8Array.of(1))));
		await Effect.runPromise(atFx(300999, saves.writeFx(key, Uint8Array.of(2))));
		expect(await Effect.runPromise(saves.readFx(key, "5-min"))).toEqual(Uint8Array.of(1));
		saves = await Effect.runPromise(createRemoteGameSaveStorageFx(storage));
		const checkpoint = "game/saves/cadence/5-min.serasave";
		storage.rejected.add(checkpoint);
		await expect(
			Effect.runPromise(atFx(301000, saves.writeFx(key, Uint8Array.of(3)))),
		).rejects.toMatchObject({
			_tag: "GameSaveStorageError",
			operation: "write",
		});
		expect(await Effect.runPromise(saves.readFx(key))).toEqual(Uint8Array.of(3));
		expect(await Effect.runPromise(saves.readFx(key, "5-min"))).toEqual(Uint8Array.of(1));
		storage.rejected.delete(checkpoint);
		await Effect.runPromise(atFx(301001, saves.writeFx(key, Uint8Array.of(4))));
		expect(await Effect.runPromise(saves.readFx(key, "5-min"))).toEqual(Uint8Array.of(4));
		expect(await Effect.runPromise(saves.readFx(key, "30-min"))).toEqual(Uint8Array.of(1));
		await Effect.runPromise(atFx(1801000, saves.writeFx(key, Uint8Array.of(5))));
		expect(await Effect.runPromise(saves.readFx(key, "30-min"))).toEqual(Uint8Array.of(5));
		expect(await Effect.runPromise(saves.readFx(key, "4-hour"))).toEqual(Uint8Array.of(1));
		await Effect.runPromise(atFx(14401000, saves.writeFx(key, Uint8Array.of(6))));
		expect(await Effect.runPromise(saves.readFx(key, "4-hour"))).toEqual(Uint8Array.of(6));
		await Effect.runPromise(atFx(14402000, saves.writeFx(key, Uint8Array.of(9), "manual")));
		const before = await Effect.runPromise(saves.listFx(key));
		await Effect.runPromise(atFx(30000000, saves.restoreFx(key, Uint8Array.of(9))));
		expect((await Effect.runPromise(saves.listFx(key))).slice(1)).toEqual(before.slice(1));
	});

	it("preserves a fatal checkpoint Cause and settles its cleanup before clearing all five slots", async () => {
		const storage = createFilesFn();
		const entered = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		const removed = Effect.runSync(Deferred.make<void>());
		const failure = new Error("Checkpoint upload rejected.");
		const defect = new Error("Concurrent checkpoint defect.");
		const mixed = Cause.combine(
			Cause.combine(Cause.fail(failure), Cause.die(defect)),
			Cause.interrupt(),
		);
		const order: string[] = [];
		const removeFilesFx = vi.fn((paths: readonly string[]) =>
			Deferred.succeed(removed, undefined).pipe(
				Effect.andThen(Effect.sync(() => order.push("clear"))),
				Effect.andThen(storage.fileSystem.removeFilesFx(paths)),
			),
		);
		const saves = await Effect.runPromise(
			createRemoteGameSaveStorageFx({
				fileSystem: {
					...storage.fileSystem,
					writeFilesFx: (files) =>
						storage.fileSystem
							.writeFilesFx(files.slice(0, 1))
							.pipe(
								Effect.andThen(Effect.failCause(mixed)),
								Effect.ensuring(
									Deferred.succeed(entered, undefined).pipe(
										Effect.andThen(Deferred.await(release)),
										Effect.andThen(
											Effect.sync(() => order.push("cleanup settled")),
										),
									),
								),
							),
					removeFilesFx,
				},
			}),
		);
		const key = {
			packageId: "settlement",
		};
		const write = Effect.runPromiseExit(saves.writeFx(key, Uint8Array.of(1)));
		await Effect.runPromise(Deferred.await(entered));
		expect(storage.files.get("game/saves/settlement/current.serasave")?.bytes).toEqual(
			Uint8Array.of(1),
		);
		expect(storage.files.get("game/saves/settlement/5-min.serasave")?.bytes).toEqual(
			Uint8Array.of(1),
		);
		const clear = Effect.runPromise(saves.clearFx(key));
		expect(Option.isNone(await Effect.runPromise(Deferred.poll(removed)))).toBe(true);
		Effect.runSync(Deferred.succeed(release, undefined));
		const exit = await write;
		await clear;
		expect(Exit.isFailure(exit)).toBe(true);
		if (!Exit.isFailure(exit)) throw new Error("Failed checkpoint was accepted.");
		expect(exit.cause.reasons).toHaveLength(1);
		const reason = exit.cause.reasons[0];
		if (!Cause.isDieReason(reason) || !Cause.isCause(reason.defect))
			throw new Error("Checkpoint Cause was flattened into a typed rejection.");
		expect(reason.defect.reasons).toMatchObject(
			mixed.reasons.map(({ annotations: _, ...reason }) => reason),
		);
		expect(order).toEqual([
			"cleanup settled",
			"clear",
		]);
		expect(removeFilesFx).toHaveBeenCalledExactlyOnceWith([
			"game/saves/settlement/current.serasave",
			"game/saves/settlement/manual.serasave",
			"game/saves/settlement/5-min.serasave",
			"game/saves/settlement/30-min.serasave",
			"game/saves/settlement/4-hour.serasave",
		]);
		expect(storage.files.size).toBe(0);
		expect(await Effect.runPromise(saves.readFx(key))).toBeNull();
	});
});
