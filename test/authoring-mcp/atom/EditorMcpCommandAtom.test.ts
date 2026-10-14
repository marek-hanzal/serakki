import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import { EditorMcpCommandAtom } from "~/authoring-mcp/atom/EditorMcpCommandAtom";

const mcpState = vi.hoisted(
	(): {
		overview: EditorMcpOverviewSchema.Type;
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
	const service = Effect.runSync(createTestEditorMcpFx(() => readTestRendererApiFn().editorMcp));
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
	it("refreshes a remounted workspace from the canonical overview", async () => {
		const registry = createRegistry();
		registry.set(EditorMcpCommandAtom, {
			type: "read",
		});
		await waitForReady(registry);
		registry.set(EditorMcpCommandAtom, {
			type: "execute",
			command: "reset-remote-auth",
		});
		await vi.waitFor(() =>
			expect(registry.get(EditorMcpCommandAtom)).toMatchObject({
				kind: "ready",
				overview: {
					remotePassword: "serakki_mcp_generated",
				},
			}),
		);

		mcpState.overview = {
			...mcpState.overview,
			remote: {
				type: "unavailable",
				message: "The tunnel stopped.",
			},
		} satisfies EditorMcpOverviewSchema.Type;
		registry.set(EditorMcpCommandAtom, {
			type: "read",
		});

		expect(await waitForReady(registry)).toMatchObject({
			kind: "ready",
			overview: {
				remotePassword: "serakki_mcp_generated",
				remote: {
					type: "unavailable",
				},
			},
		});
	});
});
