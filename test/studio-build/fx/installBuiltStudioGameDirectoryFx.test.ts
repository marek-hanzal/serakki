import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { installBuiltStudioGameDirectoryFx } from "~/studio-build/fx/installBuiltStudioGameDirectoryFx";
import { readStudioBuildInstallPlanFn } from "~/studio-build/fn/readStudioBuildInstallPlanFn";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

const artifact = {
	projectId: "project:build",
	version: "1.0",
	revision: 7,
	contentHash: "b".repeat(64),
	size: 1,
	diagnostics: [],
	pack: {
		projectId: "project:build",
		version: "1.0",
		projectRevision: 7,
		serakki: SerakkiAppVersion,
		config: {
			...studioTestConfig,
			meta: {
				...studioTestConfig.meta,
				id: "project:build",
			},
		},
	},
	resources: studioTestResources.map(({ pack, ...resource }) => ({
		...resource,
		size: pack.size,
		version: pack.version,
		hash: "a".repeat(64),
	})),
} satisfies StudioProjectBuildSchema.Type;

const descriptor = (
	version: GameDirectoryDescriptor["version"],
	source: GameDirectoryDescriptor["source"] = "user",
	contentHash = "a".repeat(64),
): GameDirectoryDescriptor => ({
	packageId: artifact.projectId,
	contentHash,
	title: "Installed title is not identity",
	version,
	serakki: SerakkiAppVersion,
	projectRevision: 1,
	source,
});

describe("Studio Build install admission", () => {
	it("blocks an unconfirmed major update before artifact read or catalog mutation", async () => {
		const installed = descriptor("1.5");
		const install = vi.fn(() =>
			Effect.succeed(descriptor("2.0", "user", artifact.contentHash)),
		);
		const catalog = Effect.runSync(
			createGameDirectoryCatalogFx({
				listFx: Effect.succeed([
					installed,
				]),
				installFx: install,
			}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
		);
		await Effect.runPromise(catalog.refreshFx);
		await expect(
			Effect.runPromise(
				installBuiltStudioGameDirectoryFx({
					artifact: {
						...artifact,
						version: "2.0",
					},
					catalog,
				}),
			),
		).rejects.toThrow("requires confirmation");
		expect(install).not.toHaveBeenCalled();

		const plan = readStudioBuildInstallPlanFn({
			games: [
				installed,
			],
			artifact: {
				...artifact,
				version: "2.0",
			},
		});
		await expect(
			Effect.runPromise(
				installBuiltStudioGameDirectoryFx({
					artifact: {
						...artifact,
						version: "2.0",
					},
					catalog,
					confirmation: plan.confirmation,
				}),
			),
		).resolves.toMatchObject({
			packageId: artifact.projectId,
			version: "2.0",
		});
		expect(install).toHaveBeenCalledOnce();
		expect(install).toHaveBeenCalledWith({
			packageId: artifact.projectId,
			expectedRevision: artifact.revision,
			contentHash: artifact.contentHash,
		});
	});
});
