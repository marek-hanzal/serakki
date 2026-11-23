import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { BufferGeometry, Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import { vi } from "vitest";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { GameClock } from "~/game-time/constant/GameClock";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createApplication, initialBoard } from "./createMainSurfaceFx.test/fixture";

// The board clock and animation sampling are real. The test omits GPU submission.
vi.mock("~/tile-rendering/fx/createLightFieldFx", () => ({
	createLightFieldFx: () =>
		Effect.succeed({
			captureFx: Effect.void,
			closeFx: Effect.void,
		}),
}));

const frameFn = (step: number, timeOfDayMs: number): GameSceneFrame => ({
	publicationId: step + 1,
	simulationStep: step,
	timeOfDayMs,
	presentation: "continue",
	board: initialBoard,
	hints: [],
});

it.effect("interpolates a seven-hour Background repeat continuously across midnight", () =>
	Effect.gen(function* () {
		const periodMs = 7 * GameClock.HourMs;
		const beforeMidnight = GameClock.DayMs - GameClock.MsPerStep;
		const ambient = {
			color: "#FFFFFF",
			intensity: 1,
		};
		const lighting = AtmosphereLightingSchema.parse({
			shadowCapacity: 1,
			backgroundPeriodMs: periodMs,
			phases: [
				{
					uid: 1,
					title: "Backdrop",
					timeOfDayMs: 0,
					blend: {
						durationMs: 0,
					},
					frame: {
						maxBrightness: 1,
						bloom: 0,
						saturation: 1,
						board: ambient,
						items: ambient,
						background: {
							mode: "repeat",
							visible: true,
							materialUid: 1,
							scale: 1,
							bloom: 0,
							illumination: ambient,
							maxBrightness: 1,
							saturation: 1,
						},
					},
				},
			],
		});
		const environment = { lighting };
		const actors = yield* createMainActorStoreFx();
		const ground = new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial());
		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				ground.geometry.dispose();
				ground.material.dispose();
			}),
		);
		yield* Effect.addFinalizer(() => actors.closeFx);

		let tween: Parameters<AnimationDriver["startTweenFx"]>[0] | undefined;
		const driver: AnimationDriver = {
			createSpringFx: () => Effect.die("Background drift uses a linear tween."),
			startTweenFx: (props) =>
				Effect.sync(() => {
					tween = props;
					return { stopFx: Effect.void };
				}),
			closeFx: Effect.void,
		};
		const renderTweenFn = (progress: number) => {
			const active = tween;
			if (active === undefined) throw new Error("Missing Background clock tween.");
			active.onUpdateFn(active.from + (active.to - active.from) * progress);
			if (progress === 1) active.onCompleteFn?.();
		};

		const boardLighting = yield* createBoardLightingFx({
			captureBackgroundFx: () => Effect.succeed([]),
			sourceIndex: yield* createLightSourceIndexFx(),
			surfaceLighting: {
				sources: yield* createArtworkLightSourcesFx(),
				readSettingsFn: () => ({
					enabled: true,
					height: 2,
					view: "lit",
				}),
			},
			time: beforeMidnight,
			readEnvironmentFn: () => environment,
			application: {
				...createApplication(),
				atmosphereFog: {
					updateFx: () => Effect.void,
					closeFx: Effect.void,
				},
			},
			surface: {
				ground,
				readLayoutFn: () => ({
					cellSize: 1,
					width: 1,
					height: 1,
					columns: 1,
					rows: 1,
				}),
			},
		}).pipe(
			Effect.provideService(MainActorStore, actors),
			Effect.provideService(AnimationDriver, driver),
		);
		yield* Effect.addFinalizer(() => boardLighting.closeFx);
		const offsetFn = () => boardLighting.readBackgroundFn()[0]?.offset;
		const expectedOffsetFn = (continuousMs: number) => (continuousMs % periodMs) / periodMs;

		yield* boardLighting.applyFrameFx(frameFn(0, beforeMidnight));
		expect(offsetFn()).toBeCloseTo(expectedOffsetFn(beforeMidnight), 12);

		yield* boardLighting.applyFrameFx(frameFn(1, 0));
		expect(tween?.durationMs).toBe(SimulationStepMs);
		renderTweenFn(0.5);
		expect(offsetFn()).toBeCloseTo(expectedOffsetFn(beforeMidnight + GameClock.MsPerStep / 2), 12);
		renderTweenFn(1);
		expect(offsetFn()).toBeCloseTo(expectedOffsetFn(GameClock.DayMs), 12);

		yield* boardLighting.applyFrameFx(frameFn(2, GameClock.MsPerStep));
		renderTweenFn(1);
		expect(offsetFn()).toBeCloseTo(expectedOffsetFn(GameClock.DayMs + GameClock.MsPerStep), 12);
	}),
);
