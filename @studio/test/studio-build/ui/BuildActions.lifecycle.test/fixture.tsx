import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { RegistryContext } from "@effect/atom-react";
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { saveStudioBuildFx } from "~studio/studio-build/fx/saveStudioBuildFx";
import { BuildCommandAtoms } from "~studio/studio-build/atom/BuildCommandAtoms";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";
import { useStudioBuildSaveController } from "~studio/studio-build/ui/useStudioBuildSaveController";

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

/** The Save lifecycle uses the actual command runtime; only the filesystem export is gated. */
export const createHostFn = async () => {
	const saveFx = vi.mocked(saveStudioBuildFx);
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	return {
		saveFx,
		resetFn: async () => {
			saveFx.mockReset().mockReturnValue(Effect.void);
		},
	};
};

export const mountActionsFn = async (initial = artifact) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const registry = AtomRegistry.make();
	let current:
		| {
				readonly save: useStudioBuildSaveController.Output;
		  }
		| undefined;
	const Probe = ({ value }: { readonly value?: StudioProjectBuildSchema.Type }) => {
		current = {
			save: useStudioBuildSaveController({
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
						version: {
							major: Number(value.version.slice(0, value.version.indexOf("."))),
							minor: Number(
								value.version.slice(value.version.indexOf(".") + 1).split("-")[0],
							),
							...(value.version.includes("-")
								? {
										suffix: value.version.slice(value.version.indexOf("-") + 1),
									}
								: {}),
						},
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
