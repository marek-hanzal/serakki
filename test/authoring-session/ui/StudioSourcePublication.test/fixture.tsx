import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
import { RegistryContext } from "@effect/atom-react";
import { Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { expect, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioProjectProvider } from "~/authoring-session/ui/StudioProjectProvider";
import { useStudioBuildController } from "~/studio-build/ui/useStudioBuildController";
import { BuildCommandAtoms } from "~/studio-build/atom/BuildCommandAtoms";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

// This fixture proves native source publication; routed admission is exercised by BuildAdmission.
vi.mock("~/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: async () => undefined,
		discardFn: async () => undefined,
	}),
}));

/** Real native source/metadata persistence with one delayed preload read and a failed Build transport. */
export const createFixture = async (projectId: string) => {
	const harness = await createProjectTestHarness("serakki-source-publication-");
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository, projectId);
	const projectRoot = await Effect.runPromise(repository.readProjectRootFx(projectId));
	if (projectRoot === null) throw new Error("Missing project root.");
	const releaseProjectFn = RendererAtomRegistry.mount(StudioProjectAtom(projectId));
	RendererAtomRegistry.set(
		GameDirectoryCatalogOwnerAtom,
		RendererRuntime.runSync(GameDirectoryCatalog),
	);
	let changedFn: ((projectId: string) => void) | undefined;
	let delayNextRead = false;
	let finishReadFn = () => {};
	let capturedReadFn = () => {};
	const readProjectFn = vi.fn(async () => {
		const current = await Effect.runPromise(repository.readProjectFx(projectId));
		if (current === null) throw new Error("Missing native project.");
		const value = serializeProjectFn(current);
		if (delayNextRead) {
			delayNextRead = false;
			capturedReadFn();
			await new Promise<void>((resolve) => {
				finishReadFn = resolve;
			});
		}
		return {
			type: "success",
			value,
		} as const;
	});
	const saveBuildVersionFn = vi.fn(
		async (request: TestStudioProjectTransport.SaveBuildVersionRequest) => ({
			type: "success" as const,
			value: await Effect.runPromise(repository.saveBuildVersionFx(request)),
		}),
	);
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			studio: {
				readProjectFn,
				saveBuildVersionFn,
				buildProjectFn: async () => ({
					type: "failure",
					error: {
						operation: "build-project",
						message: "Synthetic project compilation failed after metadata was saved.",
					},
				}),
				onProjectChangedFn: (listener: (projectId: string) => void) => {
					changedFn = listener;
					return () => {
						changedFn = undefined;
					};
				},
			},
			studioMcp: {
				setProjectContextFn: async () => undefined,
				clearProjectContextFn: async () => undefined,
			},
		},
	});
	let controller: useStudioBuildController.Output | undefined;
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Build is not mounted.");
		return controller;
	};
	const Probe = () => {
		controller = useStudioBuildController();
		return (
			<output>{`${controller.project.revision}:${controller.project.version.major}`}</output>
		);
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let generation = 0;
	const mountFn = async () => {
		const previousReads = readProjectFn.mock.calls.length;
		await act(async () => {
			root.render(
				<TranslationTestProvider>
					<RegistryContext.Provider value={RendererAtomRegistry}>
						<StudioProjectProvider
							key={generation++}
							loaded={project}
						>
							<Probe />
						</StudioProjectProvider>
					</RegistryContext.Provider>
				</TranslationTestProvider>,
			);
		});
		await act(async () => {
			await vi.waitFor(() =>
				expect(readProjectFn.mock.calls.length).toBeGreaterThan(previousReads),
			);
			await readProjectFn.mock.results.at(-1)?.value;
		});
	};
	await mountFn();
	return {
		project,
		container,
		readProjectFn,
		saveBuildVersionFn,
		readControllerFn,
		mountFn,
		startDelayedInvalidationFn: async () => {
			delayNextRead = true;
			const captured = new Promise<void>((resolve) => {
				capturedReadFn = resolve;
			});
			await act(async () => {
				changedFn?.(projectId);
				await captured;
			});
		},
		finishReadFn: () =>
			act(async () => {
				finishReadFn();
			}),
		buildFn: async (major?: number) => {
			if (major !== undefined) await act(async () => readControllerFn().setMajorFn(major));
			const previousSaves = saveBuildVersionFn.mock.calls.length;
			await act(async () => {
				readControllerFn().buildFn();
				await vi.waitFor(() => {
					expect(saveBuildVersionFn).toHaveBeenCalledTimes(previousSaves + 1);
					const result = RendererAtomRegistry.get(BuildCommandAtoms.build(projectId));
					expect(AsyncResult.isFailure(result) && !result.waiting).toBe(true);
				});
			});
		},
		readDiskVersionFn: async () => {
			await Effect.runPromise(repository.awaitIdleFx);
			return JSON.parse(await readFile(join(projectRoot, "project.json"), "utf8")).version;
		},
		closeFn: async () => {
			finishReadFn();
			await act(async () => root.unmount());
			releaseProjectFn();
			container.remove();
			Reflect.deleteProperty(window, "serakki");
			await harness.close();
		},
	};
};
