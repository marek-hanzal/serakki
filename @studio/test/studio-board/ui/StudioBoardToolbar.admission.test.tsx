// @vitest-environment jsdom
import { createFixtureFn } from "~test/resource-authoring/ui/StudioVisualCatalog.shortcuts.test/fixture";
import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioBoardGameAtom } from "~studio/studio-board/atom/StudioBoardGameAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioBoardToolbar } from "~studio/studio-board/ui/StudioBoardToolbar";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { Effect, Exit, Scope, SubscriptionRef } from "effect";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";

const callbacks = vi.hoisted(() => ({
	modeFn: (): void => undefined,
	timeFn: (_time: number): void => undefined,
}));
vi.mock("~studio/studio-board/ui/StudioBoardTimeControl", () => ({
	StudioBoardTimeControl: (props: { readonly onChangeFn: (time: number) => void }) => {
		callbacks.timeFn = props.onChangeFn;
		return null;
	},
}));
vi.mock("~studio/studio-control/ui/StudioSelect", () => ({
	StudioSelect: () => null,
}));
vi.mock("~studio/ui/ui/LinkButton", () => ({
	LinkButton: (props: { readonly "data-action"?: string; readonly onClick?: () => void }) => {
		if (
			props["data-action"] === "cycle studio board simulation mode" &&
			props.onClick !== undefined
		)
			callbacks.modeFn = props.onClick;
		return null;
	},
}));
const Board = () => {
	const project = useStudioProject();
	const state = useAtomValue(StudioBoardGameAtom);
	return (
		<StudioBoardToolbar
			project={project}
			game={state.type === "ready" ? state.resource.game : undefined}
			previewLanguage="en"
			onPreviewLanguageChangeFn={() => undefined}
		/>
	);
};
let transportScope: Scope.Closeable;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
});
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.unstubAllGlobals();
});
it("rejects a captured Board mode through Exit and admits a fresh callback afterward", async () => {
	fixture = await createFixtureFn({
		family: "artwork",
		initialPath: "/desktop/studio/visual-a/board",
		boardViewFn: () => <Board />,
	});
	const f = fixture;
	const owner = RendererRuntime.runSync(StudioBoardGameResource);
	const project = RendererAtomRegistry.get(StudioProjectAtom("visual-a"));
	if (!project) throw Error("Missing project.");
	await act(async () => {
		await RendererRuntime.runPromise(owner.syncFx(project));
		const initial = RendererRuntime.runSync(SubscriptionRef.get(owner.state));
		if (initial.type !== "ready") throw new Error("Missing live Board.");
		await initial.resource.game.requestFn({
			op: "session.activate",
			payload: {},
		});
	});
	const readSpeedUpFn = () => {
		const state = RendererRuntime.runSync(SubscriptionRef.get(owner.state));
		if (state.type !== "ready") throw Error("Missing live Board.");
		return state.resource.game.getStatusFn().cheats.speedUpGameplay;
	};
	const retainedFn = callbacks.modeFn;
	const retainedTimeFn = callbacks.timeFn;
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
			f.exitFn();
			retainedFn();
			retainedTimeFn(0);
		});
		expect(readSpeedUpFn()).toBe(false);
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	await act(async () => retainedFn());
	expect(readSpeedUpFn()).toBe(false);
	// This fixture deliberately keeps the Shell mounted after its host acknowledges Exit.
	await act(async () => callbacks.modeFn());
	await act(async () => vi.waitFor(() => expect(readSpeedUpFn()).toBe(true)));
	const state = RendererRuntime.runSync(SubscriptionRef.get(owner.state));
	if (state.type !== "ready") throw Error("Missing live Board.");
	await act(async () => retainedTimeFn(0));
	expect(state.resource.game.getStatusFn().worldTime).toBeGreaterThan(0);
	await act(async () => callbacks.timeFn(0));
	await act(async () =>
		vi.waitFor(() => expect(state.resource.game.getStatusFn().worldTime).toBe(0)),
	);
});
