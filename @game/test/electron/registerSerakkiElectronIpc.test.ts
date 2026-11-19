import { afterEach, describe, expect, it } from "vitest";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { readElectronHarness } from "./registerSerakkiElectronIpc.test/electron";
import {
	cleanupRegisteredIpcHarnesses,
	createRegisteredIpcHarness,
	invokeArguments,
} from "./registerSerakkiElectronIpc.test/fixture";

afterEach(cleanupRegisteredIpcHarnesses);

describe("registerSerakkiElectronIpcFx authorization", () => {
	it("publishes native pause once across overlapping lock and sleep and retires listeners", async () => {
		const harness = await createRegisteredIpcHarness();
		const { powerListeners, browserWindow } = readElectronHarness();
		powerListeners.get("lock-screen")?.();
		const frozen = await harness.invoke(
			SerakkiElectronApi.channels.simulationPauseRead,
			harness.trustedEvent,
		);
		powerListeners.get("suspend")?.();
		powerListeners.get("resume")?.();
		expect(
			await harness.invoke(
				SerakkiElectronApi.channels.simulationPauseRead,
				harness.trustedEvent,
			),
		).toEqual(frozen);
		expect(
			browserWindow.webContents.send.mock.calls.filter(
				([channel]) => channel === SerakkiElectronApi.channels.systemPaused,
			),
		).toEqual([
			[
				SerakkiElectronApi.channels.systemPaused,
			],
		]);
		expect(frozen).toEqual({
			revision: 1,
			paused: true,
		});
		powerListeners.get("unlock-screen")?.();
		await harness.dispose();
		expect(powerListeners.size).toBe(0);
	});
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
});
