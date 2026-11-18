import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { RegistryContext } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { saveStudioBuildFx } from "~/studio-build/fx/saveStudioBuildFx";
import { BuildCommandAtoms } from "~/studio-build/atom/BuildCommandAtoms";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";
import { useStudioBuildSaveController } from "~/studio-build/ui/useStudioBuildSaveController";
import { useStudioBuildInstallController } from "~/studio-build/ui/useStudioBuildInstallController";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import type { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

export const artifact = {
	projectId: "build-actions",
	version: "2.0",
	revision: 7,
	contentHash: "b".repeat(64),
	size: 1,
	diagnostics: [],
	pack: {
		projectId: "build-actions",
		version: "2.0",
		projectRevision: 7,
		serakki: SerakkiAppVersion,
		config: compileGameConfigFn({
			...studioTestConfig,
			meta: {
				...studioTestConfig.meta,
				id: "build-actions",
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

export const descriptorFn = (version = "1.0"): GameDirectoryFileSchema.Type => ({
	packageId: artifact.projectId,
	version,
	contentHash: "a".repeat(64),
	title: "Build actions",
	serakki: SerakkiAppVersion,
	source: "user",
	overridesBundled: false,
});

/** Real command runtime, catalog and Atom registry; only host I/O is gated by tests. */
export const createHostFn = async () => {
	const saveFx = vi.mocked(saveStudioBuildFx);
	const installFx = vi.fn<GameDirectoryStorage["installStudioBuildFx"]>();
	let games: readonly GameDirectoryFileSchema.Type[] = [];
	const catalog = Effect.runSync(
		createGameDirectoryCatalogFx().pipe(
			Effect.provideService(GameDirectoryStorage, {
				...UnusedGameDirectoryStorage,
				listFx: Effect.sync(() => games),
				installStudioBuildFx: (request) =>
					installFx(request).pipe(
						Effect.tap((installed) =>
							Effect.sync(() => {
								games = [
									...games.filter(
										({ packageId }) => packageId !== installed.packageId,
									),
									installed,
								];
							}),
						),
					),
			}),
		),
	);
	Effect.runSync(RendererRuntime.installFx(Layer.succeed(GameDirectoryCatalog, catalog)));
	RendererAtomRegistry.set(GameDirectoryCatalogOwnerAtom, catalog);
	return {
		saveFx,
		installFx,
		setGamesFn: (available: readonly GameDirectoryFileSchema.Type[]) => {
			games = available;
		},
		resetFn: async (installed: readonly GameDirectoryFileSchema.Type[] = []) => {
			games = installed;
			saveFx.mockReset().mockReturnValue(Effect.void);
			installFx.mockReset().mockImplementation((request) =>
				Effect.succeed({
					...descriptorFn(artifact.version),
					packageId: request.packageId,
					contentHash: request.contentHash,
				}),
			);
			await act(async () => RendererRuntime.runPromise(catalog.refreshFx));
		},
	};
};

export const mountActionsFn = async (initial = artifact) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const registry = AtomRegistry.make();
	registry.set(GameDirectoryCatalogOwnerAtom, RendererRuntime.runSync(GameDirectoryCatalog));
	let current:
		| {
				readonly save: useStudioBuildSaveController.Output;
				readonly install: useStudioBuildInstallController.Output;
		  }
		| undefined;
	const Probe = ({ value }: { readonly value?: StudioProjectBuildSchema.Type }) => {
		current = {
			save: useStudioBuildSaveController({
				artifact: value,
			}),
			install: useStudioBuildInstallController({
				artifact: value,
			}),
		};
		return null;
	};
	const renderFn = (value?: StudioProjectBuildSchema.Type, visible = true) =>
		act(async () => {
			if (value !== undefined) {
				const buildAtom = BuildCommandAtoms.build(value.projectId);
				registry.ensureNode(buildAtom.initialValueTarget ?? buildAtom).setInitialValue(
					AsyncResult.success({
						artifact: value,
						mountedRevision: value.revision,
						mountedVersion: value.version,
						mountedReplacementEpoch: 0,
					}),
				);
				registry.mount(StudioProjectAtom(value.projectId));
				registry.set(StudioProjectAtom(value.projectId), {
					project: {
						projectId: value.projectId,
						title: value.pack.config.meta.title,
						revision: value.revision,
						version: parseVersionFn(value.version),
						createdAtMs: 1,
						updatedAtMs: 1,
						config: prepareGameConfigFn(value.pack.config, "compiled"),
						resources: studioTestResources,
					},
				});
			}
			root.render(
				<RegistryContext.Provider value={registry}>
					<>{visible ? <Probe value={value} /> : null}</>
				</RegistryContext.Provider>,
			);
		});
	await renderFn(initial);
	return {
		renderFn,
		invalidateBuildFn: () => {
			const atom = BuildCommandAtoms.build(initial.projectId);
			registry
				.ensureNode(atom.initialValueTarget ?? atom)
				.setInitialValue(AsyncResult.initial());
		},
		readFn: () => {
			if (current === undefined) throw new Error("Expected mounted Build actions.");
			return current;
		},
		closeFn: async () => {
			await act(async () => root.unmount());
			registry.dispose();
			container.remove();
		},
	};
};
