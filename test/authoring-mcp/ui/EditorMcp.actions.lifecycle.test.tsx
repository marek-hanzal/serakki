// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./EditorMcp.shortcuts.test/fixture";

const actions = vi.hoisted(() => ({
	startFn: (): void => undefined,
	saveFn: (): void => undefined,
	setTokenFn: (_value: string): void => undefined,
	setDomainFn: (_value: string): void => undefined,
}));
vi.mock("~/authoring-mcp/ui/EditorMcpServer", () => ({
	EditorMcpServer: (props: { readonly onStartLocalFn: () => void }) => {
		actions.startFn = props.onStartLocalFn;
		return null;
	},
}));
vi.mock("~/authoring-mcp/ui/EditorMcpSettings", () => ({
	EditorMcpSettings: (props: {
		readonly onSaveNgrokFn: () => void;
		readonly onSetAuthtokenFn: (value: string) => void;
		readonly onSetNgrokDomainFn: (value: string) => void;
	}) => {
		actions.saveFn = props.onSaveNgrokFn;
		actions.setTokenFn = props.onSetAuthtokenFn;
		actions.setDomainFn = props.onSetNgrokDomainFn;
		return null;
	},
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		if (projectId === undefined) throw Error("Missing project.");
		return useAtomValue(EditorProjectAtom(projectId));
	},
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: new Map(),
		options: [],
		searchFn: () => [],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
const path = "/desktop/studio/mcp-a/mcp/server";

it.each([
	"Exit",
	"Refresh",
] as const)(
	"rejects a captured MCP action during %s without retiring accepted command settlement",
	async (command) => {
		fixture = await createFixtureFn({
			initialPath: path,
		});
		const f = fixture;
		await vi.waitFor(() => expect(f.readOverviewFn).toHaveBeenCalled());
		const retainedFn = actions.startFn;
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementation(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		try {
			await act(async () => {
				if (command === "Exit") f.exitFn();
				else f.refreshFn();
				retainedFn();
			});
			expect(f.commandFn).not.toHaveBeenCalled();
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		await act(async () => retainedFn());
		expect(f.commandFn).not.toHaveBeenCalled();
		await act(async () => actions.startFn());
		expect(f.commandFn).toHaveBeenCalledOnce();
	},
);

it("retires server and valid ngrok callbacks across project replacement and departure", async () => {
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	const startFn = actions.startFn;
	await f.navigateFn(path.replace("mcp-a", "mcp-b"));
	await act(async () => startFn());
	expect(f.commandFn).not.toHaveBeenCalled();
	await f.navigateFn(path.replace("/server", "/ngrok"));
	await act(async () => {
		actions.setTokenFn("test-token");
		actions.setDomainFn("test.ngrok-free.app");
	});
	const saveFn = actions.saveFn;
	await f.navigateFn("/outside");
	await act(async () => saveFn());
	expect(f.configureFn).not.toHaveBeenCalled();
});
