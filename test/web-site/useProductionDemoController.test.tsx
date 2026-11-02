// @vitest-environment jsdom
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { Cause, Effect, Layer } from "effect";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useProductionDemoController } from "~/production-demo/ui/useProductionDemoController";
import type { DemoGame } from "~/demo-game/type/DemoGame";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {
		production: {
			boardUid: "home",
			itemUid: "forge",
			startProductionUid: "production:workshop",
		},
	},
}));
vi.mock("~/demo-game/fx/createDemoGameFx", () => ({
	createDemoGameFx: () => operationFx,
}));
let operationFx: Effect.Effect<DemoGame, Error>;
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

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

it("preserves a nonrecoverable startup Cause at the mounted boundary", async () => {
	const cause = Cause.combine(
		Cause.fail(new Error("Expected rejection")),
		Cause.die(new Error("Cleanup defect")),
	);
	operationFx = Effect.failCause(cause);
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const Probe = () => {
		useProductionDemoController({});
		return null;
	};
	const caughtFn = vi.fn();
	const root = createRoot(document.createElement("div"), {
		onCaughtError: caughtFn,
	});
	try {
		await act(() =>
			root.render(
				<FailureBoundary>
					<Probe />
				</FailureBoundary>,
			),
		);
		expect(caughtFn).toHaveBeenCalledOnce();
		expect(caughtFn.mock.calls[0]?.[0]).toEqual(cause);
	} finally {
		await act(() => root.unmount());
	}
});

it("interrupts retired startup and records a disposal defect without updating unmounted UI", async () => {
	const releasedFn = vi.fn();
	const defect = new Error("Demo close defect");
	operationFx = Effect.never.pipe(
		Effect.ensuring(Effect.sync(releasedFn).pipe(Effect.andThen(Effect.die(defect)))),
	);
	const logFn = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const Probe = () => {
		useProductionDemoController({});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	await act(() => root.render(<Probe />));
	await act(() => root.unmount());
	expect(releasedFn).toHaveBeenCalledOnce();
	expect(logFn).toHaveBeenCalledWith(
		expect.any(String),
		expect.objectContaining({
			reasons: expect.arrayContaining([
				expect.objectContaining({
					defect,
				}),
			]),
		}),
	);
});

it("responds once to the exact watched Production's cosmetic starts and never replays reset history", async () => {
	const fixture = createGameEngineFixture();
	const { game } = fixture;
	fixture.requestFn
		.mockResolvedValueOnce({
			readSequence: 0,
			value: {
				kind: "ready",
				claims: [],
				board: {
					boardEpoch: 1,
					navigationNotice: null,
					space: "home",
					spaceUid: "home",
					actors: [
						{
							id: "owner",
							itemUid: "forge",
							revision: "r",
							position: {
								x: 0,
								y: 0,
							},
							materialUid: "asset-water",
							running: false,
							shortcutAvailable: false,
						},
					],
					deliveries: [],
					environment: {
						atmosphereUid: null,
						assignmentRevision: 0,
					},
				},
			},
		} satisfies GameWorkerProtocolSchema.Value<"board.read">)
		.mockResolvedValueOnce({
			statusRevision: 0,
			lifecycle: "active",
			playback: game.getStatusFn().playback,
			persistence: game.getStatusFn().persistence,
		});
	const closedFn = vi.fn();
	operationFx = Effect.succeed({
		game,
		closeFx: Effect.sync(closedFn),
	});
	const onStartFn = vi.fn();
	let output: useProductionDemoController.Output | undefined;
	const Probe = () => {
		output = useProductionDemoController({
			onStartFn,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const line: GameViewSchema.DetailLine = {
		executionUid: "opaque:workshop",
		productionUid: "production:workshop",
		lineUid: "line-start",
		enabled: true,
		runtimeMs: 0,
		selectedDefault: false,
		materialVisualAvailable: true,
		queueReady: true,
		playReady: true,
		controls: {
			canSelectDefault: true,
			canCancel: false,
			canClear: false,
			canRemoveLast: false,
		},
		work: {
			status: "idle",
			queuedCount: 0,
		},
		inputs: [],
	};
	const detail = {
		...createDetailProjectionFn("forge", "owner"),
		lines: [
			line,
		],
	};
	const start: GameViewSchema.Hint = {
		kind: "production-started",
		sequence: 1,
		space: "home",
		ownerItemId: "owner",
		executionUid: line.executionUid,
	};
	try {
		await act(async () => root.render(<Probe />));
		expect(output?.target).toMatchObject({
			itemId: "owner",
			watchId: 1,
		});
		expect(fixture.requestFn.mock.calls.map(([request]) => request.op)).toEqual([
			"board.read",
			"session.activate",
		]);
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("board", false);
		await act(async () =>
			fixture.publishViewFn({
				...game.getViewFn().view,
				detail,
				hints: [
					{
						...start,
						ownerItemId: "other",
					},
					{
						...start,
						executionUid: "unrelated",
					},
				],
			}),
		);
		expect(onStartFn).not.toHaveBeenCalled();
		// Completed zero-duration Jobs are absent; the bounded hint is the only transient receipt.
		await act(async () =>
			fixture.publishViewFn({
				...game.getViewFn().view,
				detail,
				hints: [
					start,
					{
						...start,
						sequence: 2,
					},
				],
			}),
		);
		expect(onStartFn).toHaveBeenCalledTimes(1);
		await act(async () =>
			fixture.publishViewFn(
				{
					...game.getViewFn().view,
					hints: [
						start,
					],
				},
				"reset",
			),
		);
		expect(onStartFn).toHaveBeenCalledTimes(1);
		await act(async () =>
			fixture.publishViewFn({
				...game.getViewFn().view,
				hints: [
					{
						...start,
						sequence: 3,
					},
				],
			}),
		);
		expect(onStartFn).toHaveBeenCalledTimes(2);
		const retainedCanSubmitFn = output?.canSubmitFn;
		expect(
			retainedCanSubmitFn?.({
				ownerItemId: "owner",
				executionUid: line.executionUid,
			}),
		).toBe(true);
		await act(async () =>
			fixture.publishDetailFn({
				...detail,
				lines: [
					{
						...line,
						enabled: false,
					},
				],
			}),
		);
		expect(
			retainedCanSubmitFn?.({
				ownerItemId: "owner",
				executionUid: line.executionUid,
			}),
		).toBe(false);
		await act(async () => root.unmount());
		expect(
			retainedCanSubmitFn?.({
				ownerItemId: "owner",
				executionUid: line.executionUid,
			}),
		).toBe(false);
	} finally {
		await act(async () => root.unmount());
	}
	expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("board", true);
	expect(closedFn).toHaveBeenCalledOnce();
});
