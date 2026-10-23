// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { exportStudioProjectFx } from "~/project-authoring/fx/exportStudioProjectFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useProjectExportController } from "~/project-authoring/ui/useProjectExportController";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

const state = vi.hoisted(() => ({
	allowed: true,
	exportFx:
		vi.fn<
			(
				props: exportStudioProjectFx.Props,
			) => Effect.Effect<exportStudioProjectFx.Result, unknown>
		>(),
}));
vi.mock("~/project-authoring/fx/exportStudioProjectFx", () => ({
	exportStudioProjectFx: state.exportFx,
}));
vi.mock("~/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => state.allowed,
	}),
}));
vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	return {
		RendererRuntime: {
			runPromiseExit: Effect.runPromiseExit,
		},
	};
});

const project: ProjectPayloadSchema.Type = {
	projectId: "studio-test",
	title: "Studio test",
	revision: 3,
	version: {
		major: 2,
		minor: 1,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	config: prepareGameConfigFn(studioTestConfig),
	resources: studioTestResources,
};
const directory = {
	name: "selected",
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Controller tests pass only native handle identity to the mocked export operation; no filesystem methods execute here.
} as FileSystemDirectoryHandle;
const result: exportStudioProjectFx.Result = {
	directory: "export",
	files: 3,
	revision: 3,
};
const disposers: Array<() => Promise<void>> = [];
const translator = createTranslatorFn({
	translations: {},
});
const mountFn = async () => {
	const registry = AtomRegistry.make();
	const releaseFn = registry.mount(StudioProjectAtom(project.projectId));
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let current: useProjectExportController.Output | undefined;
	const Probe = ({ project }: { readonly project: ProjectPayloadSchema.Type }) => {
		current = useProjectExportController({
			project,
		});
		return null;
	};
	const renderFn = (next: ProjectPayloadSchema.Type | undefined) =>
		act(async () => {
			if (next !== undefined)
				registry.set(StudioProjectAtom(next.projectId), {
					project: next,
				});
			root.render(
				<TranslationContext.Provider value={translator}>
					<RegistryContext.Provider value={registry}>
						{next === undefined ? null : <Probe project={next} />}
					</RegistryContext.Provider>
				</TranslationContext.Provider>,
			);
		});
	await renderFn(project);
	disposers.push(async () => {
		await act(async () => root.unmount());
		releaseFn();
		registry.dispose();
		container.remove();
	});
	return {
		renderFn,
		readFn: () => {
			if (current === undefined) throw new Error("Missing export controller");
			return current;
		},
	};
};

beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	state.allowed = true;
	state.exportFx.mockReset().mockReturnValue(Effect.succeed(result));
});
afterEach(async () => {
	for (const disposeFn of disposers.splice(0)) await disposeFn();
	vi.unstubAllGlobals();
});

it("opens the picker in the originating call and rejects duplicate or retired source/route callbacks", async () => {
	const choice = Promise.withResolvers<FileSystemDirectoryHandle>();
	const pickFn = vi.fn(() => choice.promise);
	vi.stubGlobal("showDirectoryPicker", pickFn);
	const fixture = await mountFn();
	const firstFn = fixture.readFn().exportFn;
	await act(async () => {
		firstFn();
		expect(pickFn).toHaveBeenCalledExactlyOnceWith({
			mode: "readwrite",
		});
		expect(state.exportFx).not.toHaveBeenCalled();
		firstFn();
		expect(pickFn).toHaveBeenCalledTimes(1);
	});
	await fixture.renderFn({
		...project,
		revision: 4,
	});
	await act(async () => {
		firstFn();
		choice.resolve(directory);
	});
	expect(pickFn).toHaveBeenCalledTimes(1);
	expect(state.exportFx).not.toHaveBeenCalled();
	state.allowed = false;
	await act(async () => fixture.readFn().exportFn());
	expect(pickFn).toHaveBeenCalledTimes(1);
	state.allowed = true;
	await act(async () => fixture.readFn().exportFn());
	expect(pickFn).toHaveBeenCalledTimes(2);
	expect(state.exportFx).toHaveBeenCalledTimes(1);
});

it("aborts a retired export and suppresses its late progress and settlement in the successor", async () => {
	vi.stubGlobal(
		"showDirectoryPicker",
		vi.fn(async () => directory),
	);
	const first = Promise.withResolvers<exportStudioProjectFx.Result>();
	const second = Promise.withResolvers<exportStudioProjectFx.Result>();
	state.exportFx
		.mockImplementationOnce((props) =>
			Effect.andThen(
				Effect.sync(() =>
					props.onProgressFn({
						phase: "saving",
						completed: 0,
						total: 3,
						file: "first",
					}),
				),
				Effect.promise(() => first.promise),
			),
		)
		.mockImplementationOnce((props) =>
			Effect.andThen(
				Effect.sync(() =>
					props.onProgressFn({
						phase: "saving",
						completed: 0,
						total: 3,
						file: "successor",
					}),
				),
				Effect.promise(() => second.promise),
			),
		);
	const fixture = await mountFn();
	await act(async () => fixture.readFn().exportFn());
	const oldRequest = state.exportFx.mock.calls[0]?.[0];
	if (oldRequest === undefined) throw new Error("Missing first export");
	expect(oldRequest.signal.aborted).toBe(false);
	await fixture.renderFn(undefined);
	expect(oldRequest.signal.aborted).toBe(true);
	await fixture.renderFn({
		...project,
		revision: 4,
	});
	await act(async () => fixture.readFn().exportFn());
	const nextRequest = state.exportFx.mock.calls[1]?.[0];
	if (nextRequest === undefined) throw new Error("Missing successor export");
	await act(async () => {
		oldRequest.onProgressFn({
			phase: "saving",
			completed: 3,
			total: 3,
			file: "retired",
		});
		first.resolve(result);
	});
	expect(fixture.readFn().state).toMatchObject({
		type: "running",
		progress: {
			file: "successor",
			completed: 0,
		},
	});
	expect(nextRequest.signal.aborted).toBe(false);
	await act(async () =>
		second.resolve({
			...result,
			revision: 4,
		}),
	);
	expect(fixture.readFn().state).toMatchObject({
		type: "success",
		result: {
			revision: 4,
		},
	});
});

it.each([
	"cancelled",
	"cleanup failure",
	"cleanup defect",
] as const)(
	"settles mixed stream abort and interruption as %s without masking cleanup",
	async (outcome) => {
		vi.stubGlobal(
			"showDirectoryPicker",
			vi.fn(async () => directory),
		);
		const completion = Promise.withResolvers<void>();
		const reasons: Cause.Reason<unknown>[] = [
			Cause.makeFailReason(
				new DOMException("signal is aborted without reason", "AbortError"),
			),
			Cause.makeInterruptReason(),
		];
		const cleanup = new Error("Could not remove export directory");
		if (outcome === "cleanup failure") reasons.push(Cause.makeFailReason(cleanup));
		else if (outcome === "cleanup defect") reasons.push(Cause.makeDieReason(cleanup));
		const cause = Cause.fromReasons(reasons);
		const diagnosticFn = vi.spyOn(console, "error").mockImplementation(() => {});
		state.exportFx.mockReturnValue(
			Effect.andThen(
				Effect.promise(() => completion.promise),
				Effect.failCause(cause),
			),
		);
		const fixture = await mountFn();
		await act(async () => fixture.readFn().exportFn());
		await act(async () => {
			fixture.readFn().cancelFn();
			completion.resolve();
		});
		if (outcome === "cancelled") {
			expect(fixture.readFn().state).toEqual({
				type: "cancelled",
			});
			expect(diagnosticFn).not.toHaveBeenCalled();
		} else {
			const settled = fixture.readFn().state;
			expect(settled.type).toBe("failure");
			if (settled.type !== "failure") throw new Error("Missing cleanup failure");
			expect(diagnosticFn).toHaveBeenCalledExactlyOnceWith("Directory save failed.", cause);
		}
	},
);
