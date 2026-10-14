import { afterEach, describe, expect, it } from "vitest";
import { Effect } from "effect";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createEditorProjectIpcRepository } from "./editor-project/ipc/support/createEditorProjectIpcRepository";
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
			SerakkiElectronApi.channels.tickTimeRead,
			harness.trustedEvent,
		);
		powerListeners.get("suspend")?.();
		powerListeners.get("resume")?.();
		expect(
			await harness.invoke(SerakkiElectronApi.channels.tickTimeRead, harness.trustedEvent),
		).toBe(frozen);
		expect(browserWindow.webContents.send).toHaveBeenCalledExactlyOnceWith(
			SerakkiElectronApi.channels.systemPaused,
		);
		powerListeners.get("unlock-screen")?.();
		await harness.dispose();
		expect(powerListeners.size).toBe(0);
	});
	it("requires current native project admission before installing Editor build bytes", async () => {
		const repository = createEditorProjectIpcRepository();
		const withProjectBuildPathFx = (
			request: Parameters<typeof repository.withProjectBuildPathFx>[0],
		) => {
			expect(request).toEqual({
				projectId: "project-one",
				expectedRevision: 1,
				contentHash: "a".repeat(64),
				requireCurrentProject: true,
			});
			return Effect.fail(
				new ProjectRepositoryError({
					operation: "read-project-build",
					message: "Native project admission rejected",
				}),
			);
		};
		const harness = await createRegisteredIpcHarness({
			type: "ready",
			repository: {
				...repository,
				withProjectBuildPathFx,
			},
		});
		await expect(
			harness.invoke(
				SerakkiElectronApi.channels.directoryInstallEditorBuild,
				harness.trustedEvent,
				{
					packageId: "project-one",
					expectedRevision: 1,
					contentHash: "a".repeat(64),
				},
			),
		).rejects.toThrow("Native project admission rejected");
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

	it("writes only bounded text from the trusted renderer", async () => {
		const harness = await createRegisteredIpcHarness();

		await expect(
			harness.invoke(
				SerakkiElectronApi.channels.clipboardWriteText,
				harness.trustedEvent,
				"http://127.0.0.1:32310/api/mcp",
			),
		).resolves.toBeUndefined();
		expect(harness.writeClipboardText).toHaveBeenCalledWith("http://127.0.0.1:32310/api/mcp");

		for (const invalid of [
			new Uint8Array(),
			"x".repeat(65_537),
		]) {
			await expect(
				harness.invoke(
					SerakkiElectronApi.channels.clipboardWriteText,
					harness.trustedEvent,
					invalid,
				),
			).rejects.toThrow("Clipboard text is invalid or too large");
		}
		expect(harness.writeClipboardText).toHaveBeenCalledTimes(1);
	});

	it("persists validated application sound levels", async () => {
		const harness = await createRegisteredIpcHarness();

		await expect(
			harness.invoke(
				SerakkiElectronApi.channels.soundWrite,
				harness.trustedEvent,
				"master",
				37,
			),
		).resolves.toBeUndefined();
		await expect(
			harness.invoke(SerakkiElectronApi.channels.soundRead, harness.trustedEvent),
		).resolves.toEqual({
			master: 37,
			music: 10,
			sfx: 5,
		});
		await expect(
			harness.invoke(
				SerakkiElectronApi.channels.soundWrite,
				harness.trustedEvent,
				"unknown",
				50,
			),
		).rejects.toThrow();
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
