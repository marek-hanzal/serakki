import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
// @vitest-environment jsdom

import { Deferred, Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";

import {
	createClientEditorMcpRequestBridgeFx,
	type EditorMcpRequestBridge,
} from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createFixture } from "./useEditorNavigationBlocker.test/fixture";

const bridges: EditorMcpRequestBridge[] = [];
afterEach(async () => {
	for (const bridge of bridges.splice(0)) await Effect.runPromise(bridge.shutdownFx);
});

const createBridge = async () => {
	const fixture = await createFixture();
	const respondRequestFn = vi.fn<EditorMcpRequestTransport["respondRequestFn"]>();
	let requestFn: Parameters<EditorMcpRequestTransport["onRequestFn"]>[0] | undefined;
	const runCommandsFx = vi.fn(() =>
		Effect.succeed({
			status: "success" as const,
			steps: [],
			text: "",
			screenshots: [],
		}),
	);
	const bridge = await Effect.runPromise(
		createClientEditorMcpRequestBridgeFx({
			refreshProjectFn: async () => {
				throw new Error("Unexpected Refresh in Board-only fixture.");
			},
			api: {
				onRequestFn: (listenerFn) => {
					requestFn = listenerFn;
					return () => undefined;
				},
				onRequestCancelFn: () => () => undefined,
				respondRequestFn,
			},
			owner: {
				state: Effect.runSync(
					SubscriptionRef.make<EditorBoardGameResource.State>({
						type: "idle",
					}),
				),
				runCommandsFx,
			},
			router: fixture.router,
			unsavedChanges: fixture.unsaved,
			writeAdmission: fixture.admission,
			runEffectFn: (effect, options) => fixture.rendererRuntime.runPromise(effect, options),
		}),
	);
	bridges.push(bridge);
	if (requestFn === undefined) throw new Error("Missing native request listener.");
	const sendFn = requestFn;
	return {
		...fixture,
		runCommandsFx,
		respondRequestFn,
		sendFn,
	};
};
const commands = [
	{
		id: "snapshot",
		type: "board" as const,
		data: {},
	},
];

it("waits for a successful dirty-draft Save before opening Board and executing the batch", async () => {
	const fixture = await createBridge();
	const saveGate = Effect.runSync(Deferred.make<void>());
	let dirty = true;
	const savedProject = {
		...fixture.project,
		revision: fixture.project.revision + 1,
	};
	const repository = fixture.rendererRuntime.runSync(ProjectRepository);
	const saveFn = vi.fn(async () => {
		await Effect.runPromise(Deferred.await(saveGate));
		dirty = false;
		vi.spyOn(repository, "readProjectFx").mockReturnValue(Effect.succeed(savedProject));
		return true;
	});
	await act(async () => {
		fixture.unsaved.registerFn("draft", {
			discardFn: () => {
				dirty = false;
			},
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: (location) => location.pathname.endsWith("/draft"),
			saveFn,
		});
	});
	await act(async () =>
		fixture.sendFn({
			kind: "board",
			id: "save",
			projectId: fixture.project.projectId,
			commands,
		}),
	);
	await vi.waitFor(() => expect(fixture.unsaved.getSnapshotFn().promptOpen).toBe(true));
	expect(fixture.runCommandsFx).not.toHaveBeenCalled();
	let decision!: Promise<void>;
	await act(async () => {
		decision = fixture.unsaved.decideFn("save");
	});
	expect(saveFn).toHaveBeenCalledOnce();
	expect(fixture.runCommandsFx).not.toHaveBeenCalled();
	await act(async () => {
		Effect.runSync(Deferred.succeed(saveGate, undefined));
		await decision;
	});
	await vi.waitFor(() =>
		expect(fixture.respondRequestFn).toHaveBeenCalledWith({
			id: "save",
			result: {
				status: "success",
				steps: [],
				text: "",
				screenshots: [],
			},
		}),
	);
	expect(fixture.router.state.location.pathname).toBe("/desktop/studio/project-one/board");
	expect(fixture.runCommandsFx).toHaveBeenCalledWith(savedProject, commands, "save", undefined);
});

it("reports cancelled dirty navigation without running any Board command", async () => {
	const fixture = await createBridge();
	await act(async () => {
		fixture.unsaved.registerFn("draft", {
			discardFn: vi.fn(),
			isDirtyFn: () => true,
			isValidFn: () => true,
			ownsRouteFn: (location) => location.pathname.endsWith("/draft"),
			saveFn: vi.fn(async () => true),
		});
	});
	await act(async () =>
		fixture.sendFn({
			kind: "board",
			id: "cancel",
			projectId: fixture.project.projectId,
			commands,
		}),
	);
	await vi.waitFor(() => expect(fixture.unsaved.getSnapshotFn().promptOpen).toBe(true));
	await act(async () => {
		await fixture.unsaved.decideFn("cancel");
	});
	await vi.waitFor(() =>
		expect(fixture.respondRequestFn).toHaveBeenCalledWith({
			id: "cancel",
			result: {
				status: "failed",
				steps: [],
				screenshots: [],
				text: expect.stringContaining("navigation was cancelled"),
				failure: {
					requestId: "cancel",
					code: "admission",
					executionStatus: "not_started",
					cancellation: "not_requested",
					message: expect.stringContaining("navigation was cancelled"),
				},
			},
		}),
	);
	expect(fixture.runCommandsFx).not.toHaveBeenCalled();
	expect(fixture.router.state.location.pathname).toBe("/desktop/studio/project-one/draft");
});

it("rejects replacement-blocked navigation and skips navigation when Board is already open", async () => {
	const fixture = await createBridge();
	const releaseFx = Effect.runSync(
		fixture.admission.acquireReplacementFx("refresh-project", () => false),
	);
	try {
		await act(async () =>
			fixture.sendFn({
				kind: "board",
				id: "blocked",
				projectId: fixture.project.projectId,
				commands,
			}),
		);
		await vi.waitFor(() =>
			expect(fixture.respondRequestFn).toHaveBeenCalledWith({
				id: "blocked",
				result: {
					status: "failed",
					steps: [],
					screenshots: [],
					text: expect.any(String),
					failure: {
						requestId: "blocked",
						code: "admission",
						executionStatus: "not_started",
						cancellation: "not_requested",
						message: expect.any(String),
					},
				},
			}),
		);
		expect(fixture.runCommandsFx).not.toHaveBeenCalled();
	} finally {
		Effect.runSync(releaseFx);
	}
	await act(async () =>
		fixture.router.navigate({
			href: "/desktop/studio/project-one/board",
		}),
	);
	const navigateFn = vi.spyOn(fixture.router, "navigate");
	await act(async () =>
		fixture.sendFn({
			kind: "board",
			id: "already",
			projectId: fixture.project.projectId,
			commands,
		}),
	);
	await vi.waitFor(() => expect(fixture.runCommandsFx).toHaveBeenCalledOnce());
	expect(navigateFn).not.toHaveBeenCalled();
});
