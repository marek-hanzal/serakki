// @vitest-environment jsdom
import { Context, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { afterEach, vi } from "vitest";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { CloudRendererLayer } from "~/cloud-runtime/layer/CloudRendererLayer";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

afterEach(() => vi.restoreAllMocks());

it.effect(
	"pauses the cloud Worker below the minimum width and rebases its clock on return without requesting account data",
	() =>
		Effect.gen(function* () {
			let width = 1280;
			vi.spyOn(window, "innerWidth", "get").mockImplementation(() => width);
			vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
			const fetchFn = vi.fn<typeof fetch>(async () => {
				throw new Error("Unexpected application request");
			});
			const context = yield* Layer.build(
				CloudRendererLayer("/api", "viewport-player", fetchFn),
			);
			const lifecycle = Context.get(context, RendererLifecycle);
			const transport = yield* createGameWorkerTransportFixtureFx();
			const client = yield* createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				createWorkerFn: transport.createWorkerFn,
				open: {
					contentKey: "cloud-viewport",
					config: createJobTestConfig(),
					initial: {
						kind: "new",
					},
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					simulation: {
						mode: "automatic",
						speedUpMultiplier: 1,
					},
					persistence: {
						kind: "none",
					},
				},
			});
			yield* bindGameWorkerHostFx(client).pipe(
				Effect.provideService(RendererLifecycle, lifecycle),
			);
			yield* Effect.promise(() =>
				client.requestFn({
					op: "session.activate",
					payload: {},
				}),
			);
			yield* Effect.promise(() => client.setPauseReasonFn("board", false));
			const readTimeFx = Effect.promise(async () => {
				const result = await client.requestFn({
					op: "studio.inspectState",
					payload: {
						focus: {
							kind: "world",
						},
					},
				});
				if (result.value.kind !== "world")
					throw new Error("Expected the Worker's world snapshot.");
				return result.value.value.time;
			});
			const initialTime = yield* readTimeFx;
			yield* TestClock.adjust(100);
			const runningTime = yield* readTimeFx;
			const step = runningTime - initialTime;
			expect(step).toBeGreaterThan(0);

			width = 1279;
			window.dispatchEvent(new Event("resize"));
			yield* Effect.promise(() =>
				vi.waitFor(() => expect(client.getStatusFn().playback.running).toBe(false)),
			);
			const pausedTime = yield* readTimeFx;
			yield* TestClock.adjust(4900);
			expect(yield* readTimeFx).toBe(pausedTime);

			width = 1280;
			window.dispatchEvent(new Event("resize"));
			yield* Effect.promise(() =>
				vi.waitFor(() => expect(client.getStatusFn().playback.running).toBe(true)),
			);
			yield* TestClock.adjust(99);
			expect(yield* readTimeFx).toBe(pausedTime);
			yield* TestClock.adjust(1);
			expect(yield* readTimeFx).toBeCloseTo(pausedTime + step, 10);
			expect(fetchFn).not.toHaveBeenCalled();
		}).pipe(Effect.scoped),
);
