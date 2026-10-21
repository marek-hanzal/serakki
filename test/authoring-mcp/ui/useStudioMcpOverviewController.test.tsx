// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StudioMcpOverviewSchema } from "~/authoring-mcp/schema/StudioMcpOverviewSchema";
import { useStudioMcpOverviewController } from "~/authoring-mcp/ui/useStudioMcpOverviewController";
import { StudioMcpCommandAtom } from "~/authoring-mcp/atom/StudioMcpCommandAtom";

const native = vi.hoisted(() => ({
	readOverviewFn: vi.fn<() => Promise<StudioMcpOverviewSchema.Type>>(),
	commandFn:
		vi.fn<
			() => Promise<{
				overview: StudioMcpOverviewSchema.Type;
			}>
		>(),
	setProjectContextFn: vi.fn(async () => {}),
	clearProjectContextFn: vi.fn(async () => {}),
	onOverviewChangedFn:
		vi.fn<(listenerFn: (overview: StudioMcpOverviewSchema.Type) => void) => () => void>(),
}));
const setup = vi.hoisted(
	(): {
		fx?: Effect.Effect<void, unknown, import("effect").Scope.Scope>;
	} => ({}),
);

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { StudioMcp } = await import("~/authoring-mcp/service/StudioMcp");
	const { createTestStudioMcpFx } = await import("~test/support/fx/createTestStudioMcpFx");
	const nativeService = Effect.runSync(createTestStudioMcpFx(() => native));
	const service = {
		...nativeService,
		subscribeOverviewFx: (listenerFn: (overview: StudioMcpOverviewSchema.Type) => void) =>
			setup.fx ?? nativeService.subscribeOverviewFx(listenerFn),
	};
	const provideFx = <A, E>(
		effect: Effect.Effect<A, E, import("~/authoring-mcp/service/StudioMcp").StudioMcp>,
	) => effect.pipe(Effect.provideService(StudioMcp, service));
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.context<
				import("~/authoring-mcp/service/StudioMcp").StudioMcp
			>().pipe(Effect.provideService(StudioMcp, service)),
			runSync: <A, E>(
				effect: Effect.Effect<A, E, import("~/authoring-mcp/service/StudioMcp").StudioMcp>,
			) => Effect.runSync(provideFx(effect)),
			runPromise: <A, E>(
				effect: Effect.Effect<A, E, import("~/authoring-mcp/service/StudioMcp").StudioMcp>,
				options?: {
					readonly signal?: AbortSignal;
				},
			) => Effect.runPromise(provideFx(effect), options),
		},
	};
});

const initial: StudioMcpOverviewSchema.Type = {
	port: 32_310,
	local: {
		type: "inactive",
	},
};
let control: useStudioMcpOverviewController.Output;
const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const Probe = () => {
	control = useStudioMcpOverviewController();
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

it("subscribes before the seed read and rejects retired events before a fresh remount read", async () => {
	let listenerFn: ((overview: StudioMcpOverviewSchema.Type) => void) | undefined;
	const unsubscribeFn = vi.fn();
	native.onOverviewChangedFn.mockImplementation((listener) => {
		listenerFn = listener;
		return unsubscribeFn;
	});
	const newer = {
		...initial,
		local: {
			type: "ready" as const,
		},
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
	await renderFn(false);
	expect(unsubscribeFn).toHaveBeenCalledOnce();
	await act(async () =>
		listenerFn?.({
			...initial,
			local: {
				type: "unavailable",
				message: "Retired event",
			},
		}),
	);
	expect(native.readOverviewFn).toHaveBeenCalledOnce();
	expect(registry.get(StudioMcpCommandAtom)).toMatchObject({
		kind: "ready",
		overview: newer,
	});
	const remounted = {
		...initial,
		local: {
			type: "ready" as const,
		},
	};
	native.readOverviewFn.mockResolvedValueOnce(remounted);
	await renderFn(true);
	expect(control.overview).toEqual(remounted);
	expect(control.pending).toBe(false);
	expect(native.commandFn).not.toHaveBeenCalled();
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
