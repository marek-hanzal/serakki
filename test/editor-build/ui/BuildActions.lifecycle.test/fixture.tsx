import { RegistryContext } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import {
	EditorBuildExport,
	type EditorBuildExportService,
} from "~/editor-build/service/EditorBuildExport";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { useEditorBuildSaveController } from "~/editor-build/ui/useEditorBuildSaveController";
import { useEditorBuildInstallController } from "~/editor-build/ui/useEditorBuildInstallController";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

export const artifact: EditorProjectBuildSchema.Type = {
	projectId: "build-actions",
	version: "2.0",
	revision: 7,
	contentHash: "b".repeat(64),
	size: 1,
	diagnostics: [],
};

export const descriptorFn = (version = "1.0"): GameDirectoryDescriptor => ({
	packageId: artifact.projectId,
	version,
	contentHash: "a".repeat(64),
	title: "Build actions",
	runtime: "mini",
	serakki: SerakkiAppVersion,
	projectRevision: 6,
	source: "user",
});

/** Real command runtime, catalog and Atom registry; only host I/O is gated by tests. */
export const createHostFn = async () => {
	const saveFx = vi.fn<EditorBuildExportService["saveArtifactFx"]>();
	const installFx = vi.fn<NonNullable<GameDirectoryCatalog.Props["installFx"]>>();
	let games: ReadonlyArray<GameDirectoryDescriptor> = [];
	const catalog = Effect.runSync(
		createGameDirectoryCatalogFx({
			listFx: Effect.sync(() => games),
			installFx: (request) => installFx(request),
		}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
	);
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.mergeAll(
				Layer.succeed(GameDirectoryCatalog, catalog),
				Layer.succeed(EditorBuildExport, {
					saveArtifactFx: (value) => saveFx(value),
				}),
			),
		),
	);
	RendererAtomRegistry.set(GameDirectoryCatalogOwnerAtom, catalog);
	return {
		saveFx,
		installFx,
		resetFn: async (installed: ReadonlyArray<GameDirectoryDescriptor> = []) => {
			games = installed;
			saveFx.mockReset().mockReturnValue(Effect.succeed(true));
			installFx.mockReset().mockImplementation((request) =>
				Effect.succeed({
					...descriptorFn(artifact.version),
					packageId: request.packageId,
					contentHash: request.contentHash,
					projectRevision: request.expectedRevision,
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
	let current:
		| {
				readonly save: useEditorBuildSaveController.Output;
				readonly install: useEditorBuildInstallController.Output;
		  }
		| undefined;
	const Probe = ({ value }: { readonly value?: EditorProjectBuildSchema.Type }) => {
		current = {
			save: useEditorBuildSaveController({
				artifact: value,
			}),
			install: useEditorBuildInstallController({
				artifact: value,
			}),
		};
		return null;
	};
	const renderFn = (value?: EditorProjectBuildSchema.Type, visible = true) =>
		act(async () => {
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					{visible ? <Probe value={value} /> : null}
				</RegistryContext.Provider>,
			);
		});
	await renderFn(initial);
	return {
		renderFn,
		readFn: () => {
			if (current === undefined) throw new Error("Expected mounted Build actions.");
			return current;
		},
		closeFn: async () => {
			await act(async () => root.unmount());
			container.remove();
		},
	};
};
