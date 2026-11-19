// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./StudioMcp.shortcuts.test/fixture";

const actions = vi.hoisted(() => ({
	startFn: (): void => undefined,
	stopFn: (): void => undefined,
}));
vi.mock("~studio/authoring-mcp/ui/StudioMcpServer", () => ({
	StudioMcpServer: (props: {
		readonly onStartLocalFn: () => void;
		readonly onStopLocalFn: () => void;
	}) => {
		actions.startFn = props.onStartLocalFn;
		actions.stopFn = props.onStopLocalFn;
		return null;
	},
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => {
		const { projectId } = useParams({
			strict: false,
		});
		if (projectId === undefined) throw Error("Missing project.");
		return useAtomValue(StudioProjectAtom(projectId));
	},
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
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

it("binds Start to the exact canonical publication before React retires its old callback", async () => {
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	await vi.waitFor(() => expect(f.readOverviewFn).toHaveBeenCalled());
	const retainedFn = actions.startFn;
	const atom = StudioProjectAtom("mcp-a");
	const publication = RendererAtomRegistry.get(atom);
	if (publication === undefined) throw new Error("Missing canonical MCP project.");
	await act(async () => {
		RendererAtomRegistry.set(atom, {
			replacement: {
				...publication,
			},
		});
		retainedFn();
	});
	expect(f.commandFn).not.toHaveBeenCalled();
	await act(async () => actions.startFn());
	expect(f.commandFn).toHaveBeenCalledExactlyOnceWith("start-local");
});
