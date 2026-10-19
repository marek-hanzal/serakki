import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { scheduleTask } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import { match } from "ts-pattern";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import type { EditorMcpCommandResultSchema } from "~/authoring-mcp/schema/EditorMcpCommandResultSchema";
import { EditorMcpCommandAtom } from "~/authoring-mcp/atom/EditorMcpCommandAtom";

const mcpState = vi.hoisted(
	(): {
		overview: EditorMcpOverviewSchema.Type;
		executeFx?: Effect.Effect<EditorMcpCommandResultSchema.Type, unknown>;
	} => ({
		overview: {
			port: 32_310,
			ngrokDomain: "stable-example.ngrok-free.app",
			remotePassword: "serakki_mcp_generated",
			local: {
				type: "inactive" as const,
			},
			remote: {
				type: "ready" as const,
				url: "https://stable-example.ngrok-free.app/api/mcp",
			},
		},
	}),
);

beforeEach(() => {
	mcpState.executeFx = undefined;
	vi.stubGlobal("window", {
		serakki: {
			editorMcp: {
				commandFn: async () => ({
					overview: mcpState.overview,
				}),
				configureFn: async () => mcpState.overview,
				readOverviewFn: async () => mcpState.overview,
			},
		},
	});
});

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { EditorMcp } = await import("~/authoring-mcp/service/EditorMcp");
	const { createTestEditorMcpFx } = await import("~test/support/fx/createTestEditorMcpFx");
	const native = Effect.runSync(createTestEditorMcpFx(() => readTestRendererApiFn().editorMcp));
	const service = {
		...native,
		executeCommandFx: (command: Parameters<typeof native.executeCommandFx>[0]) =>
			mcpState.executeFx ?? native.executeCommandFx(command),
	};
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.context<
				import("~/authoring-mcp/service/EditorMcp").EditorMcp
			>().pipe(Effect.provideService(EditorMcp, service)),
			runSync: (
				effect: import("effect").Effect.Effect<
					unknown,
					unknown,
					import("~/authoring-mcp/service/EditorMcp").EditorMcp
				>,
			) => Effect.runSync(effect.pipe(Effect.provideService(EditorMcp, service))),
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
	registry.mount(EditorMcpCommandAtom);
	return registry;
};

const waitForReady = async (registry: AtomRegistry.AtomRegistry) => {
	await vi.waitFor(() => expect(registry.get(EditorMcpCommandAtom).kind).toBe("ready"));
	return registry.get(EditorMcpCommandAtom);
};

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
	vi.unstubAllGlobals();
});

describe("EditorMcpCommandAtom", () => {
	it.each([
		Cause.die(new Error("MCP defect")),
		Cause.combine(Cause.fail(new Error("Expected rejection")), Cause.die("MCP sibling defect")),
	])("preserves the exact nonrecoverable command Cause %#", async (cause) => {
		const registry = createRegistry();
		registry.set(EditorMcpCommandAtom, {
			type: "read",
		});
		await waitForReady(registry);
		mcpState.executeFx = Effect.failCause(cause);
		try {
			registry.set(EditorMcpCommandAtom, {
				type: "execute",
				command: "start-local",
			});
		} catch (caught) {
			expect(caught).toBe(cause);
		}
		await vi.waitFor(() => {
			let failure: unknown;
			try {
				registry.get(EditorMcpCommandAtom);
			} catch (caught) {
				failure = caught;
			}
			expect(failure).toBe(cause);
		});
	});

	it("keeps an interrupted command closed to retry admission", async () => {
		const registry = createRegistry();
		registry.set(EditorMcpCommandAtom, {
			type: "read",
		});
		await waitForReady(registry);
		const executeFn = vi.fn();
		mcpState.executeFx = Effect.sync(executeFn).pipe(Effect.andThen(Effect.interrupt));
		registry.set(EditorMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		await vi.waitFor(() => expect(executeFn).toHaveBeenCalledOnce());
		expect(registry.get(EditorMcpCommandAtom)).toMatchObject({
			kind: "pending",
			action: "start-local",
		});
		registry.set(EditorMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		expect(executeFn).toHaveBeenCalledOnce();
	});

	it("retains a newer overview after a typed rejection and admits a successful retry without an event", async () => {
		const registry = createRegistry();
		registry.set(EditorMcpCommandAtom, {
			type: "read",
		});
		await waitForReady(registry);
		mcpState.executeFx = Effect.fail(new Error("Rejected command"));
		registry.set(EditorMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		await vi.waitFor(() => expect(registry.get(EditorMcpCommandAtom).kind).toBe("error"));
		const newer = {
			...mcpState.overview,
			remotePassword: "current-after-rejection",
		};
		registry.set(EditorMcpCommandAtom, {
			type: "synchronize",
			overview: newer,
		});
		expect(registry.get(EditorMcpCommandAtom)).toMatchObject({
			kind: "error",
			overview: newer,
			message: "Rejected command",
		});
		const retry = {
			...newer,
			remotePassword: "retry-response-without-event",
		};
		mcpState.executeFx = Effect.succeed({
			overview: retry,
		});
		registry.set(EditorMcpCommandAtom, {
			type: "execute",
			command: "start-local",
		});
		expect(await waitForReady(registry)).toMatchObject({
			overview: retry,
		});
	});

	it.each([
		"read",
		"configure",
		"execute",
	] as const)(
		"keeps a newer publication when an older %s response settles and retains synchronous admission",
		async (type) => {
			const registry = createRegistry();
			const onConfiguredFn = vi.fn();
			if (type !== "read") {
				registry.set(EditorMcpCommandAtom, {
					type: "read",
				});
				await waitForReady(registry);
			}
			const older = mcpState.overview;
			let resolveFn!: () => void;
			const deferred = new Promise<void>((resolve) => {
				resolveFn = resolve;
			});
			const api = readTestRendererApiFn().editorMcp;
			const readFn = vi.fn(async () => {
				await deferred;
				return older;
			});
			const configureFn = vi.fn(async () => {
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
				configureFn,
				commandFn,
			});
			const command = match(type)
				.returnType<EditorMcpCommandAtom.Command>()
				.with("read", () => ({
					type: "read",
				}))
				.with("configure", () => ({
					type: "configure",
					onConfiguredFn,
					configuration: {
						type: "ngrok",
						authtoken: "token",
						domain: "test.ngrok-free.app",
					},
				}))
				.with("execute", () => ({
					type: "execute",
					command: "start-local",
				}))
				.exhaustive();
			const requestedFn = match(type)
				.with("read", () => readFn)
				.with("configure", () => configureFn)
				.with("execute", () => commandFn)
				.exhaustive();
			registry.set(EditorMcpCommandAtom, command);
			await vi.waitFor(() => expect(requestedFn).toHaveBeenCalledOnce());
			const newer = {
				...older,
				remotePassword: "newer-publication",
			};
			registry.set(EditorMcpCommandAtom, {
				type: "synchronize",
				overview: newer,
			});
			registry.set(EditorMcpCommandAtom, {
				type: "execute",
				command: "reset-remote-auth",
			});
			expect(commandFn).toHaveBeenCalledTimes(type === "execute" ? 1 : 0);
			expect(registry.get(EditorMcpCommandAtom)).toMatchObject({
				kind: "pending",
				overview: newer,
			});
			expect(onConfiguredFn).not.toHaveBeenCalled();
			resolveFn();
			expect(await waitForReady(registry)).toMatchObject({
				overview: newer,
			});
			expect(onConfiguredFn).toHaveBeenCalledTimes(type === "configure" ? 1 : 0);
		},
	);
});
