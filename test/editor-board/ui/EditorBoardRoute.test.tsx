// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Cause, Effect, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { failedCreationProject as project } from "../fx/createEditorBoardGameResourceFx.release.test/failedCreationProject";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => project,
}));
import { StudioProjectIdBoardView } from "~/editor-entry/ui/StudioProjectIdBoardView";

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
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("raises the Board owner's exact fatal Cause instead of rendering a synchronization failure", async () => {
	const cause = Cause.combine(
		Cause.fail(new Error("Creation rejected")),
		Cause.die(new Error("Creation defect")),
	);
	const owner: EditorBoardGameResource = {
		state: Effect.runSync(
			SubscriptionRef.make<EditorBoardGameResource.State>({
				type: "fatal",
				projectId: project.projectId,
				projectRevision: project.revision,
				cause,
			}),
		),
		manualMode: Effect.runSync(SubscriptionRef.make(false)),
		syncFx: () => Effect.void,
		publishFx: () => Effect.void,
		resetFx: () => Effect.void,
		advanceNoopFx: () => Effect.void,
		releaseCurrentFx: Effect.void,
		shutdownFx: Effect.void,
		setModeFx: () => Effect.void,
		runCommandsFx: () => Effect.die("Unused Board commands"),
		registerSceneCaptureFn: () => () => undefined,
	};
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(EditorBoardGameResourceOwnerAtom, owner);
	const caughtFn = vi.fn();
	const container = document.createElement("div");
	const root = createRoot(container, {
		onCaughtError: caughtFn,
	});
	const Board = StudioProjectIdBoardView.component;
	if (Board === undefined) throw new Error("Missing Board route component.");
	try {
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<FailureBoundary>
						<Board />
					</FailureBoundary>
				</RegistryContext.Provider>,
			),
		);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0][0]).toBe(cause);
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
	}
});
