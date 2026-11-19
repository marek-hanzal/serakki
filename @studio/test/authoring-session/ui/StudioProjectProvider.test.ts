// @vitest-environment jsdom

import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { RegistryContext } from "@effect/atom-react";
import { Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

const roots: Array<ReturnType<typeof createRoot>> = [];
const releases: Array<() => void> = [];
const setProjectContext = vi.fn(() => Promise.resolve());
const clearProjectContext = vi.fn(() => Promise.resolve());
const readProject = vi.fn();
let projectChangedListener: ((projectId: string) => void) | undefined;

beforeEach(() => {
	setProjectContext.mockClear();
	clearProjectContext.mockClear();
	readProject.mockReset().mockImplementation(() => new Promise(() => {}));
	projectChangedListener = undefined;
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			studio: {
				onProjectChangedFn: (listener: (projectId: string) => void) => {
					projectChangedListener = listener;
					return () => {
						projectChangedListener = undefined;
					};
				},
				readProjectFn: readProject,
			},
			studioMcp: {
				setProjectContextFn: setProjectContext,
				clearProjectContextFn: clearProjectContext,
			},
		},
	});
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const releaseFn of releases.splice(0)) releaseFn();
	document.body.replaceChildren();
	Reflect.deleteProperty(window, "serakkiStudio");
	vi.restoreAllMocks();
});

const createProject = (revision: number, projectId: string): ProjectPayloadSchema.Type => ({
	projectId,
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
});
const resultFn = (revision: number, projectId: string) => ({
	type: "success",
	value: serializeProjectFn(createProject(revision, projectId)),
});
const mountFn = async (loaded: ProjectPayloadSchema.Type) => {
	releases.push(RendererAtomRegistry.mount(StudioProjectAtom(loaded.projectId)));
	const Probe = () => createElement("output", null, useStudioProject().revision);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () => {
		root.render(
			createElement(
				RegistryContext.Provider,
				{
					value: RendererAtomRegistry,
				},
				createElement(
					StudioProjectProvider,
					{
						loaded,
					},
					createElement(Probe),
				),
			),
		);
	});
	return {
		container,
		unmountFn: () =>
			act(async () => {
				root.unmount();
				roots.splice(roots.indexOf(root), 1);
			}),
	};
};

describe("StudioProjectProvider", () => {
	it("owns the MCP context only while its project workspace is mounted", async () => {
		const f = await mountFn(createProject(1, "context-project"));
		expect(setProjectContext).toHaveBeenCalledExactlyOnceWith("context-project");
		expect(clearProjectContext).not.toHaveBeenCalled();
		await f.unmountFn();
		expect(clearProjectContext).toHaveBeenCalledExactlyOnceWith("context-project");
	});
	it("rereads after subscribing so writes accepted after the loader are not lost", async () => {
		const projectId = "loader-subscription-gap";
		readProject.mockImplementationOnce(() => {
			expect(projectChangedListener).toBeTypeOf("function");
			return Promise.resolve(resultFn(2, projectId));
		});
		const f = await mountFn(createProject(1, projectId));
		await act(async () => {
			await vi.waitFor(() => expect(f.container.textContent).toBe("2"));
		});
		expect(readProject).toHaveBeenCalledOnce();
	});

	it("keeps the newest canonical project when the seed and native reload finish out of order", async () => {
		const projectId = "mcp-refresh-project";
		const pendingReads: Array<(result: unknown) => void> = [];
		readProject.mockImplementation(() => new Promise((resolve) => pendingReads.push(resolve)));
		const f = await mountFn(createProject(1, projectId));
		await act(async () => {
			projectChangedListener?.("another-project");
			projectChangedListener?.(projectId);
			await vi.waitFor(() => expect(pendingReads).toHaveLength(2));
		});
		await act(async () => {
			pendingReads[1]?.(resultFn(3, projectId));
			await vi.waitFor(() => expect(f.container.textContent).toBe("3"));
		});
		await act(async () => {
			pendingReads[0]?.(resultFn(2, projectId));
			await vi.waitFor(() => expect(pendingReads).toHaveLength(3));
			pendingReads[2]?.(resultFn(3, projectId));
		});
		expect(readProject).toHaveBeenCalledTimes(3);
		expect(f.container.textContent).toBe("3");
	});

	it("retires a pending seed and captured host callback when its provider unmounts", async () => {
		const projectId = "retired-seed-project";
		let finishReadFn: (value: unknown) => void = () => {};
		readProject.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finishReadFn = resolve;
				}),
		);
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const f = await mountFn(createProject(1, projectId));
		expect(readProject).toHaveBeenCalledOnce();
		const retiredCallbackFn = projectChangedListener;
		const accepted = RendererAtomRegistry.get(StudioProjectAtom(projectId));
		await f.unmountFn();
		await act(async () => {
			retiredCallbackFn?.(projectId);
			finishReadFn(resultFn(2, projectId));
		});
		expect(RendererAtomRegistry.get(StudioProjectAtom(projectId))).toBe(accepted);
		expect(readProject).toHaveBeenCalledOnce();
		expect(consoleError).not.toHaveBeenCalled();
	});
});
