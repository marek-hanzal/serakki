import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { Effect } from "effect";
import {
	cleanupRegisteredIpcHarnesses,
	createRegisteredIpcHarness,
} from "../registerSerakkiElectronIpc.test/fixture";
import { createTestSerapack } from "~test/serapack-support/fx/createTestSerapack";

const acquisition = vi.hoisted(() => {
	const state: {
		gate: Promise<void> | undefined;
	} = {
		gate: undefined,
	};
	return state;
});
vi.mock("~electron/main/serapack/createFilesystemSerapackCatalogFx", async (importOriginal) => {
	const actual =
		await importOriginal<
			typeof import("~electron/main/serapack/createFilesystemSerapackCatalogFx")
		>();
	return {
		createFilesystemSerapackCatalogFx: (
			...args: Parameters<typeof actual.createFilesystemSerapackCatalogFx>
		) =>
			actual.createFilesystemSerapackCatalogFx(...args).pipe(
				Effect.map((catalog) => ({
					...catalog,
					readFx: (...readArgs: Parameters<typeof catalog.readFx>) =>
						catalog.readFx(...readArgs).pipe(
							Effect.tap(() => {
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
});

afterEach(cleanupRegisteredIpcHarnesses);

const createHarness = async () => {
	const harness = await createRegisteredIpcHarness();
	const packageId = "leased-game";
	await mkdir(harness.userDataPaths.game.serapacks, {
		recursive: true,
	});
	await writeFile(
		join(harness.userDataPaths.game.serapacks, `${packageId}.serapack`),
		createTestSerapack(undefined, packageId),
	);
	const ownersRoot = join(harness.userDataPaths.game.installations, ".owners");
	const readPinsFn = async () => {
		const [name] = await readdir(ownersRoot);
		if (name === undefined) throw new Error("Missing native installation owner.");
		return z
			.object({
				paths: z.array(z.string()),
			})
			.parse(JSON.parse(await readFile(join(ownersRoot, name), "utf8"))).paths;
	};
	const readLeaseFn = async () => {
		const files = z
			.array(
				z.object({
					installationLeaseId: z.uuid(),
				}),
			)
			.parse(
				await harness.invoke(
					SerakkiElectronApi.channels.serapackRead,
					harness.trustedEvent,
					packageId,
				),
			);
		const [file] = files;
		if (file === undefined) throw new Error("Missing leased candidate.");
		return file.installationLeaseId;
	};
	return {
		...harness,
		readPinsFn,
		readLeaseFn,
	};
};

describe("native installation IPC leases", () => {
	it("pins before returning lazy URLs and only lets the owning trusted renderer release", async () => {
		const harness = await createHarness();
		const leaseId = await harness.readLeaseFn();
		expect(await harness.readPinsFn()).toHaveLength(1);
		await expect(
			harness.invoke(
				SerakkiElectronApi.channels.serapackReleaseInstallations,
				harness.untrustedEvent,
				[
					leaseId,
				],
			),
		).rejects.toThrow();
		// A different trusted WebContents still cannot release another renderer's token.
		await harness.invoke(
			SerakkiElectronApi.channels.serapackReleaseInstallations,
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
			SerakkiElectronApi.channels.serapackReleaseInstallations,
			harness.trustedEvent,
			[
				leaseId,
			],
		);
		expect(await harness.readPinsFn()).toEqual([]);
		await harness.invoke(
			SerakkiElectronApi.channels.serapackReleaseInstallations,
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
			SerakkiElectronApi.channels.serapackReleaseInstallations,
			harness.trustedEvent,
			[
				successor,
			],
		);
		expect(await harness.readPinsFn()).toEqual([]);
	});
});
