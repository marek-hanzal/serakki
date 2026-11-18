import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Effect, SubscriptionRef } from "effect";
import { describe, expect, it, vi } from "vitest";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { installBuiltStudioGameDirectoryFx } from "~/studio-build/fx/installBuiltStudioGameDirectoryFx";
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
		config: compileGameConfigFn({
			...studioTestConfig,
			meta: {
				...studioTestConfig.meta,
				id: "project:build",
			},
		}),
	},
	resources: studioTestResources.map(({ pack, ...resource }) => ({
		...resource,
		size: pack.size,
		version: pack.version,
		hash: "a".repeat(64),
	})),
} satisfies StudioProjectBuildSchema.Type;

describe("Studio Build install admission", () => {
	it("blocks a different gameplay major before artifact read or catalog mutation", async () => {
		const installed = {
			packageId: artifact.projectId,
			contentHash: "a".repeat(64),
			title: "Installed",
			version: "2.0",
			serakki: SerakkiAppVersion,
			source: "user",
			overridesBundled: false,
		} satisfies GameDirectoryFileSchema.Type;
		const install = vi.fn(() => Effect.succeed(installed));
		const catalog = Effect.runSync(
			createGameDirectoryCatalogFx().pipe(
				Effect.provideService(GameDirectoryStorage, {
					...UnusedGameDirectoryStorage,
					listFx: Effect.succeed([
						installed,
					]),
					installStudioBuildFx: install,
				}),
			),
		);
		await Effect.runPromise(catalog.refreshFx);
		const before = Effect.runSync(SubscriptionRef.get(catalog.state));
		await expect(
			Effect.runPromise(
				installBuiltStudioGameDirectoryFx({
					artifact,
					catalog,
				}),
			),
		).rejects.toThrow("different gameplay major version");
		expect(install).not.toHaveBeenCalled();
		expect(Effect.runSync(SubscriptionRef.get(catalog.state))).toBe(before);
	});
});
