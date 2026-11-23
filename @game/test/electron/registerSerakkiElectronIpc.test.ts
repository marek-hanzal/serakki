import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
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
});
