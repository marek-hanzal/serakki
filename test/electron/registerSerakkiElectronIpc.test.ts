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
		expect(harness.assertTrustedIpcSenderFx).toHaveBeenCalledTimes(invokeArguments.size);

		await harness.dispose();
		expect(harness.handlers.size).toBe(0);
	});

	it("waits for native clipboard settlement and propagates a rejected write", async () => {
		const harness = await createRegisteredIpcHarness();
		let rejectWriteFn!: (error: Error) => void;
		const write = new Promise<void>((_resolve, reject) => {
			rejectWriteFn = reject;
		});
		harness.writeClipboardText.mockReturnValueOnce(write);
		let settled = false;
		const result = Promise.resolve(
			harness.invoke(
				SerakkiElectronApi.channels.clipboardWriteText,
				harness.trustedEvent,
				"clipboard text",
			),
		);
		const rejection = expect(result).rejects.toThrow("Clipboard unavailable");
		void result.then(
			() => {
				settled = true;
			},
			() => {
				settled = true;
			},
		);
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(harness.writeClipboardText).toHaveBeenCalledOnce();
		expect(settled).toBe(false);
		rejectWriteFn(new Error("Clipboard unavailable"));
		await rejection;
	});
});
