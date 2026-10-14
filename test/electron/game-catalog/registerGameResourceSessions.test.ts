import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { Effect } from "effect";
import {
	cleanupRegisteredIpcHarnesses,
	createRegisteredIpcHarness,
} from "../registerSerakkiElectronIpc.test/fixture";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const acquisition = vi.hoisted(() => {
	const state: {
		gate: Promise<void> | undefined;
		sessions: string[];
	} = {
		gate: undefined,
		sessions: [],
	};
	return state;
});
vi.mock(
	"~electron/main/game-catalog/createFilesystemGameDirectoryCatalogFx",
	async (importOriginal) => {
		const actual =
			await importOriginal<
				typeof import("~electron/main/game-catalog/createFilesystemGameDirectoryCatalogFx")
			>();
		return {
			createFilesystemGameDirectoryCatalogFx: (
				...args: Parameters<typeof actual.createFilesystemGameDirectoryCatalogFx>
			) =>
				actual.createFilesystemGameDirectoryCatalogFx(...args).pipe(
					Effect.map((catalog) => ({
						...catalog,
						readFx: (...readArgs: Parameters<typeof catalog.readFx>) =>
							catalog.readFx(...readArgs).pipe(
								Effect.tap((files) => {
									for (const file of files)
										if (file.resourceSessionId !== undefined)
											acquisition.sessions.push(file.resourceSessionId);
									const gate = acquisition.gate;
									acquisition.gate = undefined;
									return gate === undefined
										? Effect.void
										: Effect.promise(() => gate);
								}),
							),
					})),
				),
		};
	},
);

afterEach(cleanupRegisteredIpcHarnesses);

const createHarness = async () => {
	const harness = await createRegisteredIpcHarness();
	const packageId = "leased-game";
	const source = join(harness.userDataPaths.game.root, "selected");
	await Effect.runPromise(
		writeTestGameDirectoryFx(source, testGameDirectoryConfig, packageId).pipe(
			Effect.provide(NodeServices.layer),
		),
	);
	await harness.invoke(SerakkiElectronApi.channels.directoryImport, harness.trustedEvent, source);
	acquisition.sessions = [];
	const readPinsFn = async () =>
		acquisition.sessions.filter(
			(id) => harness.games.readResourceFn(id, "asset-water") !== undefined,
		);
	const readLeaseFn = async () => {
		const files = z
			.array(
				z.object({
					resourceSessionId: z.uuid(),
				}),
			)
			.parse(
				await harness.invoke(
					SerakkiElectronApi.channels.directoryRead,
					harness.trustedEvent,
					packageId,
				),
			);
		const [file] = files;
		if (file === undefined) throw new Error("Missing leased candidate.");
		return file.resourceSessionId;
	};
	return {
		...harness,
		readPinsFn,
		readLeaseFn,
	};
};

describe("native resource URL sessions", () => {
	it("pins before returning lazy URLs and only lets the owning trusted renderer release", async () => {
		const harness = await createHarness();
		const leaseId = await harness.readLeaseFn();
		expect(await harness.readPinsFn()).toHaveLength(1);
		await expect(
			harness.invoke(
				SerakkiElectronApi.channels.directoryReleaseResources,
				harness.untrustedEvent,
				[
					leaseId,
				],
			),
		).rejects.toThrow();
		// A different trusted WebContents still cannot release another renderer's token.
		await harness.invoke(
			SerakkiElectronApi.channels.directoryReleaseResources,
			{
				...harness.trustedEvent,
				sender: harness.untrustedEvent.sender,
			},
			[
				leaseId,
			],
		);
		expect(await harness.readPinsFn()).toHaveLength(1);
		await harness.invoke(
			SerakkiElectronApi.channels.directoryReleaseResources,
			harness.trustedEvent,
			[
				leaseId,
			],
		);
		expect(await harness.readPinsFn()).toEqual([]);
		await harness.invoke(
			SerakkiElectronApi.channels.directoryReleaseResources,
			harness.trustedEvent,
			[
				leaseId,
			],
		);
		expect(await harness.readPinsFn()).toEqual([]);
	});

	it.each([
		"destroyed",
		"render-process-gone",
	])("releases the exact consumer on %s", async (event) => {
		const harness = await createHarness();
		await harness.readLeaseFn();
		expect(await harness.readPinsFn()).toHaveLength(1);
		harness.trustedEvent.sender.emit(event);
		await vi.waitFor(async () => expect(await harness.readPinsFn()).toEqual([]));
	});

	it("rejects acquisition completed after a crash without releasing the successor renderer's lease", async () => {
		const harness = await createHarness();
		let finishReadFn!: () => void;
		acquisition.gate = new Promise<void>((resolveFn) => {
			finishReadFn = resolveFn;
		});
		const first = harness.readLeaseFn();
		const rejected = expect(first).rejects.toThrow("consumer closed during acquisition");
		await vi.waitFor(async () => expect(await harness.readPinsFn()).toHaveLength(1));
		harness.trustedEvent.sender.emit("render-process-gone");
		await vi.waitFor(async () => expect(await harness.readPinsFn()).toEqual([]));
		const successor = await harness.readLeaseFn();
		finishReadFn();
		await rejected;
		expect(await harness.readPinsFn()).toHaveLength(1);
		await harness.invoke(
			SerakkiElectronApi.channels.directoryReleaseResources,
			harness.trustedEvent,
			[
				successor,
			],
		);
		expect(await harness.readPinsFn()).toEqual([]);
	});
});
