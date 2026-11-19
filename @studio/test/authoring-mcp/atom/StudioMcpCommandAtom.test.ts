import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";

import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import { match } from "ts-pattern";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import type { StudioMcpCommandResultSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandResultSchema";
import { StudioMcpCommandAtom } from "~studio/authoring-mcp/atom/StudioMcpCommandAtom";

const mcpState = vi.hoisted(
	(): {
		overview: StudioMcpOverviewSchema.Type;
		executeFx?: Effect.Effect<StudioMcpCommandResultSchema.Type, unknown>;
	} => ({
		overview: {
			port: 32_310,
			local: {
				type: "inactive" as const,
			},
		},
	}),
);

beforeEach(() => {
	mcpState.executeFx = undefined;
	vi.stubGlobal("window", {
		serakkiStudio: {
			studioMcp: {
				commandFn: async () => ({
					overview: mcpState.overview,
				}),
				readOverviewFn: async () => mcpState.overview,
			},
		},
	});
});

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { StudioMcp } = await import("~studio/authoring-mcp/service/StudioMcp");
	const { createTestStudioMcpFx } = await import("~test/support/fx/createTestStudioMcpFx");
	const native = Effect.runSync(createTestStudioMcpFx(() => readTestRendererApiFn().studioMcp));
	const service = {
		...native,
		executeCommandFx: (command: Parameters<typeof native.executeCommandFx>[0]) =>
			mcpState.executeFx ?? native.executeCommandFx(command),
	};
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.context<
				import("~studio/authoring-mcp/service/StudioMcp").StudioMcp
			>().pipe(Effect.provideService(StudioMcp, service)),
			runSync: (
				effect: import("effect").Effect.Effect<
					unknown,
					unknown,
					import("~studio/authoring-mcp/service/StudioMcp").StudioMcp
				>,
			) => Effect.runSync(effect.pipe(Effect.provideService(StudioMcp, service))),
		},
	};
});

const registries: AtomRegistry.AtomRegistry[] = [];

const createRegistry = () => {
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	registry.mount(StudioMcpCommandAtom);
	return registry;
};

const waitForReady = async (registry: AtomRegistry.AtomRegistry) => {
	await vi.waitFor(() => expect(registry.get(StudioMcpCommandAtom).kind).toBe("ready"));
	return registry.get(StudioMcpCommandAtom);
};

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
	vi.unstubAllGlobals();
});

describe("StudioMcpCommandAtom", () => {
	it("preserves the exact nonrecoverable command Cause", async () => {
		const cause = Cause.combine(
			Cause.fail(new Error("Expected rejection")),
			Cause.die("MCP sibling defect"),
		);
		const registry = createRegistry();
		registry.set(StudioMcpCommandAtom, {
			type: "read",
		});
		await waitForReady(registry);
		mcpState.executeFx = Effect.failCause(cause);
		try {
			registry.set(StudioMcpCommandAtom, {
				type: "execute",
				command: "start-local",
			});
		} catch (caught) {
			expect(caught).toBe(cause);
		}
		await vi.waitFor(() => {
			let failure: unknown;
			try {
				registry.get(StudioMcpCommandAtom);
			} catch (caught) {
				failure = caught;
			}
			expect(failure).toBe(cause);
		});
	});

	it("keeps an interrupted command closed to retry admission", async () => {
		const registry = createRegistry();
		registry.set(StudioMcpCommandAtom, {
			type: "read",
		});
		await waitForReady(registry);
		const executeFn = vi.fn();
		mcpState.executeFx = Effect.sync(executeFn).pipe(Effect.andThen(Effect.interrupt));
		registry.set(StudioMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		await vi.waitFor(() => expect(executeFn).toHaveBeenCalledOnce());
		expect(registry.get(StudioMcpCommandAtom)).toMatchObject({
			kind: "pending",
			action: "start-local",
		});
		registry.set(StudioMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		expect(executeFn).toHaveBeenCalledOnce();
	});

	it("retains a newer overview after a typed rejection and admits a successful retry without an event", async () => {
		const registry = createRegistry();
		registry.set(StudioMcpCommandAtom, {
			type: "read",
		});
		await waitForReady(registry);
		mcpState.executeFx = Effect.fail(new Error("Rejected command"));
		registry.set(StudioMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		await vi.waitFor(() => expect(registry.get(StudioMcpCommandAtom).kind).toBe("error"));
		const newer = {
			...mcpState.overview,
			local: {
				type: "ready" as const,
			},
		};
		registry.set(StudioMcpCommandAtom, {
			type: "synchronize",
			overview: newer,
		});
		expect(registry.get(StudioMcpCommandAtom)).toMatchObject({
			kind: "error",
			overview: newer,
			message: "Rejected command",
		});
		const retry = {
			...newer,
			local: {
				type: "inactive" as const,
			},
		};
		mcpState.executeFx = Effect.succeed({
			overview: retry,
		});
		registry.set(StudioMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		expect(await waitForReady(registry)).toMatchObject({
			overview: retry,
		});
	});

	it.each([
		"read",
		"execute",
	] as const)(
		"keeps a newer publication when an older %s response settles and retains synchronous admission",
		async (type) => {
			const registry = createRegistry();
			if (type !== "read") {
				registry.set(StudioMcpCommandAtom, {
					type: "read",
				});
				await waitForReady(registry);
			}
			const older = mcpState.overview;
			let resolveFn!: () => void;
			const deferred = new Promise<void>((resolve) => {
				resolveFn = resolve;
			});
			const api = readTestRendererApiFn().studioMcp;
			const readFn = vi.fn(async () => {
				await deferred;
				return older;
			});
			const commandFn = vi.fn(async () => {
				await deferred;
				return {
					overview: older,
				};
			});
			Object.assign(api, {
				readOverviewFn: readFn,
				commandFn,
			});
			const command = match(type)
				.returnType<StudioMcpCommandAtom.Command>()
				.with("read", () => ({
					type: "read",
				}))
				.with("execute", () => ({
					type: "execute",
					command: "start-local",
				}))
				.exhaustive();
			const requestedFn = match(type)
				.with("read", () => readFn)
				.with("execute", () => commandFn)
				.exhaustive();
			registry.set(StudioMcpCommandAtom, command);
			await vi.waitFor(() => expect(requestedFn).toHaveBeenCalledOnce());
			const newer = {
				...older,
				local: {
					type: "ready" as const,
				},
			};
			registry.set(StudioMcpCommandAtom, {
				type: "synchronize",
				overview: newer,
			});
			registry.set(StudioMcpCommandAtom, {
				type: "execute",
				command: "stop-local",
			});
			expect(commandFn).toHaveBeenCalledTimes(type === "execute" ? 1 : 0);
			expect(registry.get(StudioMcpCommandAtom)).toMatchObject({
				kind: "pending",
				overview: newer,
			});
			resolveFn();
			expect(await waitForReady(registry)).toMatchObject({
				overview: newer,
			});
		},
	);
});
