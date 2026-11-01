// @vitest-environment jsdom
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { Cause, Effect, Layer } from "effect";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useProductionDemoController } from "~/production-demo/ui/useProductionDemoController";
import type { DemoGame } from "~/demo-game/type/DemoGame";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startFx } from "~/game-start/fx/startFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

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

it("confirms the exact Production start once per committed batch, independently of its Line UID", async () => {
	const base = createJobTestConfig();
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				forge: {
					...base.items.forge,
					lines: base.items.forge.lines.map((line) => ({
						...line,
						uid: "line-start",
						input: [],
					})),
					production: {
						maxQueueSize: 2,
						lines: [
							{
								uid: "production:workshop",
								lineUid: "line-start",
								runtimeMs: 0,
								show: "condition:always",
								hide: "condition:never",
								ui: "default",
								default: false,
							},
						],
					},
				},
			},
			spaces: base.spaces.map((space) =>
				space.uid === "home"
					? {
							...space,
							board: [
								{
									itemUid: "forge",
									x: 0,
									y: 0,
								},
								{
									itemUid: "forge",
									x: 1,
									y: 0,
								},
							],
						}
					: space,
			),
		}),
	);
	const session = await createTestGameSession({
		config,
		tickIntervalMs: 60_000,
		startPaused: true,
	});
	const { game } = Effect.runSync(
		createGameEngineResourceFx({
			...session,
			config,
			resources: [],
			getResourceUrlFn: (uid) => uid,
		}),
	);
	await session.runFn(startFx());
	const [owner, other] = game.getSnapshotFn().items.filter((item) => item.item.uid === "forge");
	if (owner === undefined || other === undefined)
		throw new Error("Expected both workshop owners.");
	const closedFn = vi.fn();
	operationFx = Effect.succeed({
		game,
		closeFx: game.disposeWithoutSaveFx.pipe(
			Effect.orDie,
			Effect.ensuring(Effect.sync(closedFn)),
		),
	});
	const onStartFn = vi.fn();
	const Probe = () => {
		useProductionDemoController({
			onStartFn,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const executionUid = readItemLineUseUidFn({
		type: "production",
		uid: "production:workshop",
	});
	try {
		await act(async () => root.render(<Probe />));
		const rejected = await Effect.runPromiseExit(
			game.runFx(
				startLineFx({
					ownerItemId: owner.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line-start",
					}),
				}),
			),
		);
		expect(rejected._tag).toBe("Failure");
		expect(onStartFn).not.toHaveBeenCalled();
		await game.runFn(
			enqueueLineFx({
				ownerItemId: other.id,
				executionUid,
			}),
		);
		await game.runFn(
			advanceRuntimeElapsedFx({
				elapsedMs: 100,
			}),
		);
		expect(onStartFn).not.toHaveBeenCalled();
		await game.runFn(
			enqueueLineFx({
				ownerItemId: owner.id,
				executionUid,
			}),
		);
		await game.runFn(
			enqueueLineFx({
				ownerItemId: owner.id,
				executionUid,
			}),
		);
		expect(onStartFn).not.toHaveBeenCalled();
		await game.runFn(
			advanceRuntimeElapsedFx({
				elapsedMs: 200,
			}),
		);
		expect(game.getSnapshotFn().jobs).toEqual([]);
		expect(game.getSnapshotFn().jobQueue).toEqual([]);
		expect(onStartFn).toHaveBeenCalledTimes(1);
		await game.runFn(
			enqueueLineFx({
				ownerItemId: owner.id,
				executionUid,
			}),
		);
		await game.runFn(
			advanceRuntimeElapsedFx({
				elapsedMs: 100,
			}),
		);
		expect(onStartFn).toHaveBeenCalledTimes(2);
	} finally {
		await act(async () => root.unmount());
	}
	expect(closedFn).toHaveBeenCalledOnce();
});
