// @vitest-environment jsdom
import { createFixtureFn } from "~test/resource-authoring/ui/EditorVisualCatalog.shortcuts.test/fixture";
import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorBoardGameAtom } from "~/editor-board/atom/EditorBoardGameAtom";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { EditorBoardToolbar } from "~/editor-board/ui/EditorBoardToolbar";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { SubscriptionRef } from "effect";
import type { EditorBoardModeSchema } from "~/editor-board/schema/EditorBoardModeSchema";

const callbacks = vi.hoisted(() => ({
	modeFn: (_mode: EditorBoardModeSchema.Type): void => undefined,
}));
vi.mock("~/ui/ui/SegmentedControl", () => ({
	SegmentedControl: (props: {
		readonly onChangeFn: (mode: EditorBoardModeSchema.Type) => void;
	}) => {
		callbacks.modeFn = props.onChangeFn;
		return null;
	},
}));
const Board = () => {
	const project = useEditorProject();
	const state = useAtomValue(EditorBoardGameAtom);
	return (
		<EditorBoardToolbar
			project={project}
			game={state.type === "ready" ? state.resource.game : undefined}
		/>
	);
};
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});
it.each([
	"Exit",
	"Refresh",
] as const)(
	"rejects a captured Board mode during %s and admits a fresh callback after settlement",
	async (command) => {
		fixture = await createFixtureFn({
			family: "artwork",
			initialPath: "/desktop/studio/visual-a/board",
			boardViewFn: () => <Board />,
		});
		const f = fixture;
		const owner = RendererRuntime.runSync(EditorBoardGameResource);
		const project = RendererAtomRegistry.get(EditorProjectAtom("visual-a"));
		if (!project) throw Error("Missing project.");
		await act(async () => {
			await RendererRuntime.runPromise(owner.syncFx(project));
		});
		const retainedFn = callbacks.modeFn;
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
				retainedFn("manual");
			});
			expect(RendererRuntime.runSync(SubscriptionRef.get(owner.manualMode))).toBe(false);
		} finally {
			await act(async () => gate.resolve());
		}
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		await act(async () => retainedFn("manual"));
		expect(RendererRuntime.runSync(SubscriptionRef.get(owner.manualMode))).toBe(false);
		// This fixture deliberately keeps the Shell mounted after its host acknowledges Exit.
		await act(async () => callbacks.modeFn("manual"));
		expect(RendererRuntime.runSync(SubscriptionRef.get(owner.manualMode))).toBe(true);
	},
);
