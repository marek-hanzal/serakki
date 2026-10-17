// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import { useEditorMcpOverviewController } from "~/authoring-mcp/ui/useEditorMcpOverviewController";
import { EditorMcpCommandAtom } from "~/authoring-mcp/atom/EditorMcpCommandAtom";

const native = vi.hoisted(() => ({
	readOverviewFn: vi.fn<() => Promise<EditorMcpOverviewSchema.Type>>(),
	commandFn:
		vi.fn<
			() => Promise<{
				overview: EditorMcpOverviewSchema.Type;
			}>
		>(),
	configureFn: vi.fn<() => Promise<EditorMcpOverviewSchema.Type>>(),
	setProjectContextFn: vi.fn(async () => {}),
	clearProjectContextFn: vi.fn(async () => {}),
	onOverviewChangedFn:
		vi.fn<(listenerFn: (overview: EditorMcpOverviewSchema.Type) => void) => () => void>(),
}));
const setup = vi.hoisted(
	(): {
		fx?: Effect.Effect<void, unknown, import("effect").Scope.Scope>;
	} => ({}),
);

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { EditorMcp } = await import("~/authoring-mcp/service/EditorMcp");
	const { createTestEditorMcpFx } = await import("~test/support/fx/createTestEditorMcpFx");
	const nativeService = Effect.runSync(createTestEditorMcpFx(() => native));
	const service = {
		...nativeService,
		subscribeOverviewFx: (listenerFn: (overview: EditorMcpOverviewSchema.Type) => void) =>
			setup.fx ?? nativeService.subscribeOverviewFx(listenerFn),
	};
	const provideFx = <A, E>(
		effect: Effect.Effect<A, E, import("~/authoring-mcp/service/EditorMcp").EditorMcp>,
	) => effect.pipe(Effect.provideService(EditorMcp, service));
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.context<
				import("~/authoring-mcp/service/EditorMcp").EditorMcp
			>().pipe(Effect.provideService(EditorMcp, service)),
			runSync: <A, E>(
				effect: Effect.Effect<A, E, import("~/authoring-mcp/service/EditorMcp").EditorMcp>,
			) => Effect.runSync(provideFx(effect)),
			runPromise: <A, E>(
				effect: Effect.Effect<A, E, import("~/authoring-mcp/service/EditorMcp").EditorMcp>,
				options?: {
					readonly signal?: AbortSignal;
				},
			) => Effect.runPromise(provideFx(effect), options),
		},
	};
});

const initial: EditorMcpOverviewSchema.Type = {
	port: 32_310,
	remotePassword: "initial-password",
	local: {
		type: "inactive",
	},
	remote: {
		type: "inactive",
	},
};
let control: useEditorMcpOverviewController.Output;
const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const Probe = () => {
	control = useEditorMcpOverviewController();
	return null;
};
const mountFn = async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	const renderFn = (visible: boolean) =>
		act(async () =>
			root.render(
				<RegistryContext value={registry}>{visible ? <Probe /> : null}</RegistryContext>,
			),
		);
	await renderFn(true);
	return {
		renderFn,
		registry,
	};
};
beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.clearAllMocks();
	setup.fx = undefined;
	native.readOverviewFn.mockResolvedValue(initial);
	native.commandFn.mockResolvedValue({
		overview: initial,
	});
	native.configureFn.mockResolvedValue(initial);
	native.onOverviewChangedFn.mockReturnValue(() => {});
});
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("subscribes before reading, retires late events and lets an admitted command settle across a fresh remount", async () => {
	let listenerFn: ((overview: EditorMcpOverviewSchema.Type) => void) | undefined;
	const unsubscribeFn = vi.fn();
	native.onOverviewChangedFn.mockImplementation((listener) => {
		listenerFn = listener;
		return unsubscribeFn;
	});
	const newer = {
		...initial,
		remotePassword: "seed-time-publication",
	};
	native.readOverviewFn.mockImplementationOnce(async () => {
		expect(listenerFn).toBeDefined();
		await Promise.resolve();
		listenerFn?.(newer);
		return initial;
	});
	const { renderFn, registry } = await mountFn();
	expect(control.overview).toEqual(newer);
	expect(native.readOverviewFn).toHaveBeenCalledOnce();
	let settleFn!: () => void;
	const pending = new Promise<void>((resolveFn) => {
		settleFn = resolveFn;
	});
	const settled = {
		...initial,
		remotePassword: "accepted-command-response",
	};
	native.commandFn.mockImplementationOnce(async () => {
		await pending;
		return {
			overview: settled,
		};
	});
	await act(async () => control.startLocalFn());
	expect(control.pending).toBe(true);
	await renderFn(false);
	expect(unsubscribeFn).toHaveBeenCalledOnce();
	expect(native.readOverviewFn).toHaveBeenCalledOnce();
	await act(async () => {
		listenerFn?.({
			...initial,
			remotePassword: "retired-event",
		});
		settleFn();
	});
	expect(native.readOverviewFn).toHaveBeenCalledOnce();
	expect(registry.get(EditorMcpCommandAtom)).toMatchObject({
		kind: "ready",
		overview: settled,
	});
	const remounted = {
		...settled,
		remotePassword: "fresh-remount-read",
	};
	native.readOverviewFn.mockResolvedValueOnce(remounted);
	await renderFn(true);
	expect(control.overview).toEqual(remounted);
	expect(control.pending).toBe(false);
	expect(native.commandFn).toHaveBeenCalledOnce();
	expect(native.readOverviewFn).toHaveBeenCalledTimes(2);
});

it("still seeds the finite overview when subscription setup fails", async () => {
	const failure = new Error("Subscription unavailable");
	native.onOverviewChangedFn.mockImplementationOnce(() => {
		throw failure;
	});
	const diagnosticFn = vi.spyOn(console, "error").mockImplementation(() => {});
	await mountFn();
	expect(control.overview).toEqual(initial);
	expect(native.readOverviewFn).toHaveBeenCalledOnce();
	expect(diagnosticFn).toHaveBeenCalledOnce();
});

it("does not seed a read after pending subscription setup is retired", async () => {
	let settleFn!: () => void;
	const pending = new Promise<void>((resolveFn) => {
		settleFn = resolveFn;
	});
	let signal: AbortSignal | undefined;
	setup.fx = Effect.promise((setupSignal) => {
		signal = setupSignal;
		return pending;
	});
	const { renderFn } = await mountFn();
	expect(signal?.aborted).toBe(false);
	expect(native.readOverviewFn).not.toHaveBeenCalled();
	await renderFn(false);
	expect(signal?.aborted).toBe(true);
	await act(async () => settleFn());
	expect(native.readOverviewFn).not.toHaveBeenCalled();
});
