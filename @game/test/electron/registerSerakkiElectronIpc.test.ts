import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { unzipSync } from "fflate";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	cleanupRegisteredIpcHarnesses,
	createRegisteredIpcHarness,
	invokeArguments,
} from "./registerSerakkiElectronIpc.test/fixture";

afterEach(cleanupRegisteredIpcHarnesses);

describe("registerSerakkiElectronIpcFx authorization", () => {
	it("registers every capability behind the trusted-renderer boundary", async () => {
		const harness = await createRegisteredIpcHarness();
		expect(Array.from(harness.handlers.keys()).sort()).toEqual(
			Array.from(invokeArguments.keys()).sort(),
		);

		for (const [channel, args] of invokeArguments) {
			await expect(harness.invoke(channel, harness.untrustedEvent, ...args)).rejects.toThrow(
				"authorize test renderer",
			);
		}

		await harness.dispose();
		expect(harness.handlers.size).toBe(0);
	});

	it("hard-resets the trusted data root and ignores a renderer-supplied path", async () => {
		const harness = await createRegisteredIpcHarness();
		await harness.invoke(
			SerakkiElectronApi.channels.userDataHardReset,
			harness.trustedEvent,
			"/untrusted-path",
		);
		expect(harness.relaunch).toHaveBeenCalledWith({
			args: [
				...process.argv.slice(1),
				`--serakki-hard-reset=${harness.userDataPaths.root}`,
			],
		});
		expect(harness.exit).toHaveBeenCalledWith(0);
	});

	it("admits the export's game identity before the save dialog and snapshots exactly that key", async () => {
		const harness = await createRegisteredIpcHarness();
		for (const malformed of [
			"",
			42,
		]) {
			await expect(
				harness.invoke(
					SerakkiElectronApi.channels.diagnosticsExport,
					harness.trustedEvent,
					malformed,
				),
			).rejects.toThrow();
		}
		expect(harness.showSaveDialog).not.toHaveBeenCalled();

		const readArchiveFn = async (candidate: unknown) => {
			const filePath = join(harness.userDataPath, "diagnostics.zip");
			harness.showSaveDialog.mockResolvedValueOnce({
				canceled: false,
				filePath,
			});
			await expect(
				harness.invoke(
					SerakkiElectronApi.channels.diagnosticsExport,
					harness.trustedEvent,
					candidate,
				),
			).resolves.toBe(true);
			return Object.keys(unzipSync(await readFile(filePath)));
		};

		expect(await readArchiveFn(null)).toEqual([
			"manifest.json",
		]);
		expect(harness.savesSnapshot).not.toHaveBeenCalled();

		await readArchiveFn("package:open");
		expect(harness.savesSnapshot).toHaveBeenCalledExactlyOnceWith({
			packageId: "package:open",
		});
		expect(harness.showSaveDialog).toHaveBeenCalledTimes(2);
	});
});
