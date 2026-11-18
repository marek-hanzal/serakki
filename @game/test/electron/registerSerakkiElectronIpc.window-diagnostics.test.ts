import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { afterEach, describe, expect, it } from "vitest";
import {
	cleanupRegisteredIpcHarnesses,
	createRegisteredIpcHarness,
} from "./registerSerakkiElectronIpc.test/fixture";

afterEach(cleanupRegisteredIpcHarnesses);

describe("registerSerakkiElectronIpcFx native presentation", () => {
	it("only trusted renderers can request the destructive restart", async () => {
		const harness = await createRegisteredIpcHarness();
		await expect(
			harness.invoke(SerakkiElectronApi.channels.userDataHardReset, harness.untrustedEvent),
		).rejects.toThrow();
		expect(harness.relaunch).not.toHaveBeenCalled();
		expect(harness.exit).not.toHaveBeenCalled();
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
