// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Layer } from "effect";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import type { z } from "zod";
import { CounterSchema } from "~/counter/schema/CounterSchema";
import { createCatalogEntryAccessFn } from "~studio/authoring-session/fn/createCatalogEntryAccessFn";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";

const state = vi.hoisted(() => {
	const write: {
		current?: Effect.Effect<unknown, unknown>;
	} = {};
	const project: {
		current?: ProjectPayloadSchema.Type;
	} = {};
	return {
		write,
		project,
		writeFn: vi.fn(),
		navigateFn: vi.fn().mockResolvedValue(undefined),
	};
});
vi.mock("~/renderer/service/RendererRuntime", async (importOriginal) => {
	const { RendererRuntime: runtime } =
		await importOriginal<typeof import("~/renderer/service/RendererRuntime")>();
	return {
		RendererRuntime: {
			installFx: runtime.installFx,
			dispose: runtime.dispose,
			runSync: runtime.runSync,
			runPromiseExit: vi.fn(runtime.runPromiseExit),
		},
	};
});
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: state.navigateFn,
	}),
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => state.project.current,
}));
vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: () => undefined,
}));
vi.mock("~studio/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (input: unknown) =>
		Effect.suspend(() => {
			state.writeFn(input);
			return state.write.current ?? Effect.void;
		}),
}));

const project = ProjectPayloadSchema.parse({
	projectId: "project",
	title: studioTestConfig.meta.title,
	config: {
		...studioTestConfig,
		counters: [
			{
				uid: 12010,
				title: "Unused",
			},
		],
	},
	version: {
		major: 1,
		minor: 0,
	},
	revision: 1,
	createdAtMs: 1,
	updatedAtMs: 1,
	resources: [],
});

const counter = project.config.counters[0]!;
const access = createCatalogEntryAccessFn(
	{
		uid: counter.uid,
		isNew: false,
	},
	{
		readFn: (config) => config.counters,
		writeFn: (config, counters) => ({
			...config,
			counters,
		}),
	},
);
const location = createRouter({
	routeTree: createRootRoute(),
	history: createMemoryHistory(),
}).state.location;
let form: useStudioCatalogEntryDraft.Output<z.infer<typeof CounterSchema>>;
const Surface = () => {
	form = useStudioCatalogEntryDraft({
		commandName: "counter",
		uid: counter.uid,
		isNew: false,
		fallback: counter,
		schema: CounterSchema,
		readDefinitionFn: access.readDefinitionFn,
		replaceConfigFn: access.replaceConfigFn,
		listLocation: location,
		detailLocation: location,
		route: {
			paths: [],
			params: {},
		},
		returnToDetail: true,
	});
	return <span>{form.error instanceof Error ? form.error.message : null}</span>;
};
class FailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}
let root: Root;
let container: HTMLDivElement;
const caughtFn = vi.fn();
beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.succeed(RuntimeIdentityFx, Effect.succeed("selected-copy-id")),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
beforeEach(() => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	state.project.current = project;
	state.write.current = undefined;
	state.writeFn.mockClear();
	state.navigateFn.mockClear();
	caughtFn.mockClear();
	vi.mocked(RendererRuntime.runPromiseExit).mockClear();
	container = document.createElement("div");
	root = createRoot(container, {
		onCaughtError: caughtFn,
	});
});
afterEach(async () => {
	await act(async () => root.unmount());
	vi.restoreAllMocks();
});
const mountFn = async () =>
	act(async () =>
		root.render(
			<FailureBoundary>
				<Surface />
			</FailureBoundary>,
		),
	);
const expected = new ProjectOperationError({
	reason: "invalid-config",
	message: "Cannot save this counter.",
});

it("keeps an isolated typed save failure recoverable", async () => {
	state.write.current = Effect.fail(expected);
	await mountFn();
	await act(async () => {
		await form.saveFn();
	});
	expect(container.textContent).toContain(expected.message);
	expect(caughtFn).not.toHaveBeenCalled();
	expect(state.navigateFn).not.toHaveBeenCalled();
});

it.each([
	Cause.fail(new Error("Unexpected Board publication failure")),
	Cause.combine(Cause.fail(expected), Cause.die(new Error("Settlement defect"))),
])("preserves exact nonrecoverable save Cause: %s", async (cause) => {
	state.write.current = Effect.failCause(cause);
	const execution = vi.mocked(RendererRuntime.runPromiseExit);
	await mountFn();
	await act(async () => {
		await form.saveFn();
	});
	expect(caughtFn).toHaveBeenCalledOnce();
	const exit = await execution.mock.results.at(-1)?.value;
	if (exit === undefined || !Exit.isFailure(exit)) throw new Error("Expected execution failure.");
	expect(caughtFn.mock.calls[0][0]).toBe(exit.cause);
	expect(container.firstChild).toBeNull();
	expect(state.navigateFn).not.toHaveBeenCalled();
});

it("claims one draft save and reports its exact nonrecoverable Cause after retirement", async () => {
	const gate = Effect.runSync(Deferred.make<void>());
	const cause = Cause.combine(
		Cause.fail(expected),
		Cause.die(new Error("Retired settlement defect")),
	);
	state.write.current = Deferred.await(gate).pipe(
		Effect.andThen(Effect.failCause(cause)),
		Effect.uninterruptible,
	);
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	await mountFn();
	let pending!: Promise<boolean>;
	await act(async () => {
		pending = form.saveFn();
		expect(await form.saveFn()).toBe(false);
	});
	expect(state.writeFn).toHaveBeenCalledOnce();
	expect(form.pending).toBe(true);
	await act(async () => root.render(null));
	Effect.runSync(Deferred.succeed(gate, undefined));
	await act(async () => {
		expect(await pending).toBe(false);
	});
	const exit = await vi.mocked(RendererRuntime.runPromiseExit).mock.results.at(-1)?.value;
	if (exit === undefined || !Exit.isFailure(exit)) throw new Error("Expected execution failure.");
	expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
		"Retired counter command failed.",
		exit.cause,
	);
	expect(state.navigateFn).not.toHaveBeenCalled();
});
