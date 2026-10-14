import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	cleanupRegisteredIpcHarnesses,
	createRegisteredIpcHarness,
} from "../registerSerakkiElectronIpc.test/fixture";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

afterEach(cleanupRegisteredIpcHarnesses);

describe("registerSerakkiElectronIpcFx GameDirectory storage", () => {
	it("preserves list, candidate read, and user removal", async () => {
		const harness = await createRegisteredIpcHarness();
		const event = harness.trustedEvent;
		const packageId = "serakki-test";
		const source = join(harness.userDataPaths.game.root, "selected");
		await Effect.runPromise(
			writeTestGameDirectoryFx(source, testGameDirectoryConfig, packageId).pipe(
				Effect.provide(NodeServices.layer),
			),
		);
		await harness.invoke(SerakkiElectronApi.channels.directoryImport, event, source);
		await expect(
			harness.invoke(SerakkiElectronApi.channels.directoryList, event),
		).resolves.toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					packageId,
					source: "user",
				}),
			]),
		);
		await expect(
			harness.invoke(SerakkiElectronApi.channels.directoryRead, event, packageId),
		).resolves.toEqual([
			expect.objectContaining({
				packageId,
				config: expect.objectContaining({
					meta: expect.objectContaining({
						id: packageId,
					}),
				}),
				resources: expect.arrayContaining([
					expect.objectContaining({
						url: expect.stringMatching(/^serakki:\/\/app\/game\/resource\?/),
					}),
				]),
				source: "user",
			}),
		]);
		await expect(
			harness.invoke(SerakkiElectronApi.channels.directoryRemove, event, packageId),
		).resolves.toBeUndefined();
		await expect(
			harness.invoke(SerakkiElectronApi.channels.directoryRead, event, packageId),
		).resolves.toEqual([]);
	});
});
