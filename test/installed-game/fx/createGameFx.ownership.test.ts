import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createHarness } from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

it("rejects a cyclic selected save without discarding the live Game or replacing Current", async () => {
	const config = createJobTestConfig();
	const input = config.items.forge.lines[0].input[1];
	if (input.type !== "materials") throw new Error("Expected material fixture.");
	input.query.selector = {
		type: "item",
		itemUid: "forge",
	};
	const malformed = encodeSerakkiSaveFn({
		version: "1.0",
		state: StateSchema.parse({
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "initial",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "initial",
				})]: "initial",
			},
			jobs: [],
			jobQueue: [],
			items: [
				{
					id: "runtime:cycle",
					itemUid: "forge",
					location: {
						scope: "input",
						ownerItemId: "runtime:cycle",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
						inputIndex: 1,
					},
				},
			],
		}),
	});
	const file: GameDirectoryStorage.InstalledFile = {
		packageId: config.meta.id,
		filename: "test-game",
		contentHash: "a".repeat(64),
		title: config.meta.title,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		config,
		resources: [],
		source: "user",
		overridesBundled: false,
	};
	const directoryStorage: GameDirectoryStorage = {
		listFx: Effect.succeed([
			file,
		]),
		readFx: () =>
			Effect.succeed([
				file,
			]),
		removeFx: () => Effect.void,
	};
	let current: Uint8Array | null = null;
	const restoreFx = vi.fn((_key: GameSaveStorage.Key, bytes: Uint8Array) =>
		Effect.sync(() => {
			current = bytes.slice();
		}),
	);
	const saveStorage: GameSaveStorage = {
		listFx: () => Effect.succeed([]),
		readFx: (_key, slot) => Effect.sync(() => (slot === "manual" ? malformed : current)),
		writeFx: (_key, bytes) =>
			Effect.sync(() => {
				current = bytes.slice();
			}),
		restoreFx,
		clearFx: () => Effect.void,
	};
	const harness = createHarness((packageId) =>
		createGameFx({
			packageId,
			runRendererEffectFn: Effect.runSync,
		})
			.pipe(
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
				Effect.provideService(
					GameIncidentStorage,
					Effect.runSync(
						createTestGameIncidentStorageFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.incident,
						),
					),
				),
			)
			.pipe(
				Effect.provideService(GameDirectoryStorage, directoryStorage),
				Effect.provideService(SimpleModePreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(GameSaveStorage, saveStorage),
			)
			.pipe(Effect.flatMap(createGameEngineResourceFx)),
	);
	const owner = harness.startLease(config.meta.id);
	const lease = await owner.promise;
	await harness.adopt(lease);
	const resource = lease.resource;
	try {
		await Effect.runPromise(resource.game.flushSaveFx);
		const saved = current;
		expect(saved).not.toBeNull();
		const snapshot = resource.game.getSnapshotFn();
		await expect(
			harness.runtime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.restoreFx({
							resource,
							slot: "manual",
						}),
					),
				),
			),
		).rejects.toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: [
					{
						type: "item:ownership-cycle",
						itemIds: [
							"runtime:cycle",
						],
					},
				],
			},
		});
		expect(await harness.current()).toBe(resource);
		expect(resource.game.getSnapshotFn()).toBe(snapshot);
		expect(resource.game.getFatalErrorFn()).toBeNull();
		expect(restoreFx).not.toHaveBeenCalled();
		expect(current).toEqual(saved);
		await Effect.runPromise(
			resource.game.runFx(
				spawnItemFx({
					id: "runtime:after-invalid-restore",
					itemUid: "forge",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "initial",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
			),
		);
		expect(resource.game.getSnapshotFn().items).toHaveLength(1);
	} finally {
		await harness.release(resource);
		await owner.close();
	}
});
