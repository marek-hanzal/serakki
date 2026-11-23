// long-file: 768 lines; one Board lighting clock: committed-time acceptance, retarget coalescing and the bounded handoff share one generation and the mutable handoff whose sampler, light-field LUTs and background every refresh projects. The material celestial key is private to its samplers.
import { GameClock } from "~/game-time/constant/GameClock";
import type { CelestialLight } from "~/lighting/type/CelestialLight";
import type { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import type { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { match, P } from "ts-pattern";
import { captureAtmosphereLightingFn } from "~/game-scene/fn/captureAtmosphereLightingFn";
import { blendCelestialLightFn } from "~/lighting/fn/blendCelestialLightFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { Effect, Exit, Scope } from "effect";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import type { BoardLighting } from "~/game-scene/service/BoardLighting";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import type { MainSurface } from "~/game-scene/service/MainSurface";
import { prepareLightContributorsFx } from "~/game-scene/fx/prepareLightContributorsFx";
import { publishLightFrameFx } from "~/game-scene/fx/publishLightFrameFx";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { GraphicsSettingsSchema } from "~/settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/settings/constant/defaultGraphicsSettings";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";

const celestialMaterialArcTiltDegrees = 80;

/** Material Sun and Moon keys: each body's arc tilts toward the fixed camera, in its exact billboard basis. */
const readCelestialLightFn = (lighting: AtmosphereLighting): CelestialLight => {
	const readBodyFn = (
		kind: "sun" | "moon",
	): readonly [
		number,
		number,
		number,
		number,
	] => {
		let x = 0,
			y = 0,
			z = 0,
			strength = 0;
		for (const body of lighting.bodies) {
			if (body.kind !== kind) continue;
			// A vertical arc across the image leans toward the viewer; ground shadows keep their own orbit.
			const phase = ((315 - body.angle) * Math.PI) / 180;
			const tilt = (celestialMaterialArcTiltDegrees * Math.PI) / 180;
			const side = -Math.cos(phase);
			const forward = Math.sin(phase) * Math.cos(tilt);
			const dx = (side + forward) * Math.SQRT1_2;
			const dy = (-side + forward) * Math.SQRT1_2;
			const dz = Math.sin(phase) * Math.sin(tilt);
			// The fixed camera's exact billboard basis, after authored Board Y reflection.
			x += (dx - dy) * Math.SQRT1_2 * body.strength;
			y += ((-(dx + dy) * Math.SQRT1_2) / 2 + (dz * Math.sqrt(3)) / 2) * body.strength;
			z += ((dx + dy) * Math.sqrt(3 / 8) + dz / 2) * body.strength;
			strength += body.strength;
		}
		return [
			x,
			y,
			z,
			strength,
		];
	};
	return [
		...readBodyFn("sun"),
		...readBodyFn("moon"),
	];
};

const readCelestialSampleFn = (
	lighting: AtmosphereLighting,
): captureAtmosphereLightingFn.Sample => ({
	lighting,
	get celestialLight() {
		return readCelestialLightFn(lighting);
	},
});

/** Owns bounded clock interpolation and its handoff sampler; each frame publishes this Board's light contributors under that sampler. */
export const createBoardLightingFx = Effect.fn("createBoardLightingFx")(function* ({
	time,
	readEnvironmentFn,
	application,
	surface,
	artworkLights,
	readAdditionalSourcesFn,
	readGraphicsSettingsFn = () => defaultGraphicsSettings,
	captureBackgroundFx,
	sourceIndex,
}: {
	readonly captureBackgroundFx: (
		samples: readonly AtmosphereBackgroundSample[],
	) => Effect.Effect<readonly AtmosphereBackgroundSample[]>;
	readonly sourceIndex: createLightSourceIndexFx.Owner;
	readonly time: GameTimeSchema.Type;
	readonly readEnvironmentFn: () => AtmosphereEnvironment;
	readonly application: SceneApplication;
	readonly surface: Pick<MainSurface, "ground" | "readLayoutFn">;
	readonly readGraphicsSettingsFn?: () => GraphicsSettingsSchema.Type;
	readonly readAdditionalSourcesFn?: () => readonly PointLight[];
	readonly artworkLights: createArtworkLightSourcesFx.Owner;
}) {
	const driver = yield* AnimationDriver;
	const store = yield* MainActorStore;
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const scope = yield* Scope.make();
	let visible = time;
	let target = time;
	let profile = readEnvironmentFn();
	let targetProfile = profile;
	let appliedClock:
		| {
				readonly boardEpoch: number;
				readonly simulationStep: number;
		  }
		| undefined;
	// Ordinary simulation receipts coalesce; a new assignment immediately replaces the visible handoff.
	let pendingRetarget = false;
	const offsets = new Map<number, number>();
	let visibleOffsets = new Map<number, number>();
	let handoffBackground: readonly AtmosphereBackgroundSample[] = [];
	let handoff:
		| {
				readonly from: AtmosphereEnvironment;
				readonly sourceSampleFn?: (
					x: number,
					y: number,
				) => captureAtmosphereLightingFn.Sample;
				readonly fromTime: number;
				readonly to: AtmosphereEnvironment;
				readonly toTime: number;
				readonly progress: number;
		  }
		| undefined;
	let current = sampleAtmosphereEnvironmentFn(profile, time);
	let background = sampleAtmosphereBackgroundFn(profile, time);
	let bodyKey: readonly number[] = [];
	let clearSamplesFn = () => {};
	let previousUniformField: readonly unknown[] | undefined;
	const initialSample = readCelestialSampleFn(current);
	let sampleFn: (x: number, y: number) => captureAtmosphereLightingFn.Sample = () =>
		initialSample;
	let capturePoints: readonly {
		readonly x: number;
		readonly y: number;
	}[] = [];
	let ground = new Float32Array(0);
	let fogField: Float32Array | undefined;
	let fogHeight = 0;
	const fieldSize = 33;
	let bloomEnabled = false;
	let animation: AnimationDriver.Control | undefined;
	let generation = 0;
	let closed = false;
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			generation += 1;
			clearSamplesFn();
		}).pipe(
			Effect.ensuring(Scope.close(scope, Exit.void)),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	const closeFx = closeExitFx.pipe(
		Effect.flatMap((exit) => exit),
		Effect.uninterruptible,
	);
	return yield* Effect.gen(function* () {
		const field = yield* Effect.acquireRelease(
			createLightFieldFx({
				application,
				ground: surface.ground,
				sourceIndex: sourceIndex.frame,
				sources: artworkLights.texture,
			}),
			(field) => field.closeFx,
		);
		// Remove the native fog hook before its borrowed source table can retire.
		yield* Effect.addFinalizer(() => application.atmosphereFog.updateFx(undefined));
		const refreshBackgroundFx = Effect.sync(() => {
			const sampledProfile = profile,
				sampledTime = visible,
				sampledHandoff = handoff;
			const activePeriods = new Set<number>();
			const offsetSamplesFn = (samples: readonly AtmosphereBackgroundSample[]) =>
				samples.map((sample) => {
					const periodMs = sample.periodMs ?? 0;
					if (periodMs === 0) return sample;
					activePeriods.add(periodMs);
					if (!offsets.has(periodMs))
						offsets.set(periodMs, (target / periodMs) % 1);
					return {
						...sample,
						offset: visibleOffsets.get(periodMs) ?? offsets.get(periodMs) ?? 0,
					};
				});
			background =
				sampledHandoff === undefined
					? offsetSamplesFn(sampleAtmosphereBackgroundFn(sampledProfile, sampledTime))
					: [
							...handoffBackground.map((sample) => ({
								...sample,
								weight: sample.weight * (1 - sampledHandoff.progress),
							})),
							...offsetSamplesFn(
								sampleAtmosphereBackgroundFn(
									sampledHandoff.to,
									sampledHandoff.toTime,
								),
							).map((sample) => ({
								...sample,
								weight: sample.weight * sampledHandoff.progress,
							})),
						];
			// Only the visible/target definitions retain offsets; edits and re-entry cannot accumulate history.
			for (const sample of sampleAtmosphereBackgroundFn(targetProfile, target))
				if (sample.periodMs) activePeriods.add(sample.periodMs);
			for (const periodMs of offsets.keys())
				if (!activePeriods.has(periodMs)) {
					offsets.delete(periodMs);
					visibleOffsets.delete(periodMs);
				}
		});
		const refreshFieldsFx = (uniform: boolean) =>
			Effect.sync(() => {
				const uniformField = uniform
					? [
							current.board.color,
							current.board.intensity,
							current.maxBrightness,
							current.saturation,
							current.shadowCapacity,
							current.bloom,
							current.fog?.ambientColor,
							current.fog?.density,
							current.fog?.height,
						]
					: undefined;
				if (
					uniformField === undefined ||
					previousUniformField === undefined ||
					uniformField.some((value, index) => value !== previousUniformField?.[index])
				) {
					// Two adjacent LUT planes share one upload: incident RGB/ceiling, then grading/shadow fill/bloom.
					const nextGround = new Float32Array(fieldSize * fieldSize * 8);
					let nextFog: Float32Array | undefined;
					fogHeight = 0;
					bloomEnabled = false;
					for (let y = 0; y < fieldSize; y++)
						for (let x = 0; x < fieldSize; x++) {
							const { lighting: sample } = sampleFn(
								x / (fieldSize - 1),
								y / (fieldSize - 1),
							);
							const offset = (y * fieldSize * 2 + x) * 4;
							const sky = readLightRadianceFn(sample.board);
							nextGround[offset] = sky.red;
							nextGround[offset + 1] = sky.green;
							nextGround[offset + 2] = sky.blue;
							nextGround[offset + 3] = sample.maxBrightness ** 2.2;
							nextGround[offset + fieldSize * 4] = sample.saturation;
							nextGround[offset + fieldSize * 4 + 1] = sample.shadowCapacity;
							nextGround[offset + fieldSize * 4 + 2] = sample.bloom;
							bloomEnabled ||= sample.bloom > 0;
							if (sample.fog !== undefined && sample.fog.density > 0) {
								nextFog ??= new Float32Array(fieldSize * fieldSize * 8);
								const fog = sample.fog;
								fogHeight = Math.max(fogHeight, fog.height);
								const ambient = readLightRadianceFn({
									color: fog.ambientColor,
									intensity: sample.board.intensity,
								});
								nextFog[offset] = fog.density;
								nextFog[offset + 1] = fog.height * fog.density;
								nextFog[offset + fieldSize * 4] = ambient.red * fog.density;
								nextFog[offset + fieldSize * 4 + 1] = ambient.green * fog.density;
								nextFog[offset + fieldSize * 4 + 2] = ambient.blue * fog.density;
							}
						}
					if (
						nextFog === undefined ||
						fogField === undefined ||
						nextFog.some((value, index) => value !== fogField?.[index])
					)
						fogField = nextFog;
					if (
						ground.length !== nextGround.length ||
						nextGround.some((value, index) => value !== ground[index])
					)
						ground = nextGround;
				}
				previousUniformField = uniformField;
			});
		const refreshFx = Effect.gen(function* () {
			if (closed) return;
			clearSamplesFn();
			clearSamplesFn = () => {};
			const sampledProfile = profile,
				sampledTime = visible,
				sampledHandoff = handoff;
			const uniform = match(sampledHandoff)
				.with(undefined, () => {
					sampleFn = (x) =>
						readCelestialSampleFn(
							sampleAtmosphereEnvironmentFn(sampledProfile, sampledTime, {
								x,
							}),
						);
					return sampledProfile.transition === undefined;
				})
				.with(
					{
						sourceSampleFn: P.select(P.not(undefined)),
					},
					(sourceSampleFn, handoff) => {
						sampleFn = (x, y) => {
							const targetSample = sampleAtmosphereEnvironmentFn(
								handoff.to,
								handoff.toTime,
								{
									x,
								},
							);
							const progress = handoff.progress;
							const from = sourceSampleFn(x, y);
							return {
								lighting: {
									...blendAtmosphereLightingFn(
										from.lighting,
										targetSample,
										progress,
									),
									bodies: targetSample.bodies,
								},
								get celestialLight(): CelestialLight {
									return blendCelestialLightFn([
										{
											light: from.celestialLight,
											weight: 1 - progress,
										},
										{
											light: readCelestialLightFn(targetSample),
											weight: progress,
										},
									]);
								},
							};
						};
						return false;
					},
				)
				.otherwise((handoff) => {
					sampleFn = (x) => {
						const position = {
							x,
						};
						const targetSample = sampleAtmosphereEnvironmentFn(
							handoff.to,
							handoff.toTime,
							position,
						);
						const progress = handoff.progress;
						return readCelestialSampleFn(
							blendAtmosphereLightingFn(
								sampleAtmosphereEnvironmentFn(
									handoff.from,
									handoff.fromTime,
									position,
								),
								targetSample,
								progress,
							),
						);
					};
					return (
						handoff.from.transition === undefined && handoff.to.transition === undefined
					);
				});
			const center = sampleFn(0.5, 0.5);
			current = center.lighting;
			if (uniform) {
				// The immutable sample belongs to this exact visible time, including borrowed old samplers.
				const sample = {
					lighting: current,
					celestialLight: center.celestialLight,
				};
				sampleFn = () => sample;
			}
			yield* refreshBackgroundFx;
			yield* refreshFieldsFx(uniform);
			if (!uniform) {
				const readSampleFn = sampleFn;
				const samples = new Map<number, Map<number, captureAtmosphereLightingFn.Sample>>();
				// One render may query the same receiver for its face and its shadow. Moving poses
				// cannot accumulate samples across frames, and old samplers retain their own inputs.
				clearSamplesFn = () => samples.clear();
				sampleFn = (x, y) => {
					let column = samples.get(x);
					if (column === undefined) {
						column = new Map();
						samples.set(x, column);
					}
					let illumination = column.get(y);
					if (illumination === undefined) {
						illumination = readSampleFn(x, y);
						column.set(y, illumination);
					}
					return illumination;
				};
			}
			bodyKey = [
				...(handoff === undefined
					? []
					: [
							handoff.progress,
						]),
				...current.bodies.flatMap((body) => [
					body.angle,
					body.strength,
				]),
				...(profile.transition === undefined
					? []
					: [
							profile.transition.progress,
						]),
				...(profile.transition !== undefined
					? [
							visible,
						]
					: []),
			];
			yield* application.frames.invalidateFx;
		});
		const prepareFn = () => {
			if (closed) return;
			clearSamplesFn();
			const graphics = readGraphicsSettingsFn();
			const layout = surface.readLayoutFn();
			const { sources, casters, faces } = runSyncFn(
				prepareLightContributorsFx({
					store,
					billboardQuaternion: application.billboardQuaternion,
					shadows: graphics.shadows,
					cellSize: layout.cellSize,
					additionalSources: readAdditionalSourcesFn?.() ?? [],
				}),
			);
			capturePoints = [
				...faces,
				...casters,
			].map(({ x, y }) => ({
				x: (x * layout.cellSize) / layout.width,
				y: (y * layout.cellSize) / layout.height,
			}));
			runSyncFn(
				publishLightFrameFx({
					application,
					field,
					sourceIndex,
					artworkLights,
					advancedMaterials: graphics.advancedMaterials,
					layout,
					sources,
					casters,
					faces,
					sampleFn,
					fieldLighting: {
						shadowProgress:
							handoff?.sourceSampleFn === undefined ? undefined : handoff.progress,
						ground,
						size: fieldSize,
						bodyKey,
						policyKey: [
							handoff?.from,
							handoff?.to,
							handoff?.progress,
							profile.lighting,
							profile.transition?.from,
							profile.transition?.progress,
						],
					},
					fog:
						fogField === undefined
							? undefined
							: {
									field: fogField,
									height: fogHeight,
								},
					bloomEnabled,
				}),
			);
		};
		yield* Effect.acquireRelease(
			application.frames.addBeforeRenderListenerFx(prepareFn),
			(removeFn) => Effect.sync(removeFn),
		);
		yield* Effect.addFinalizer(() => Effect.suspend(() => animation?.stopFx ?? Effect.void));
		yield* refreshFx;
		/** Accept each simulation budget once, independently of any unfinished visual handoff. */
		const acceptClockFx = (
			next: number,
			simulationElapsedMs: number,
			settings: AtmosphereEnvironment,
		) =>
			Effect.sync(() => {
				const steps = simulationElapsedMs / SimulationStepMs;
				const clockJump = next !== advanceGameTimeFn(target, steps);
				for (const sample of sampleAtmosphereBackgroundFn(settings, next)) {
					const periodMs = sample.periodMs ?? 0;
					if (periodMs > 0 && !offsets.has(periodMs))
						offsets.set(periodMs, (target / periodMs) % 1);
				}
				const driftFrom = new Map(visibleOffsets);
				const driftDistance = new Map<number, number>();
				for (const [periodMs, offset] of offsets) {
					const nextOffset = clockJump
						? (next / periodMs) % 1
						: (offset + (steps * GameClock.MsPerStep) / periodMs) % 1;
					const from = driftFrom.get(periodMs) ?? offset;
					driftFrom.set(periodMs, from);
					driftDistance.set(periodMs, (nextOffset - from + 1) % 1);
					offsets.set(periodMs, nextOffset);
				}
				return {
					clockJump,
					driftFrom,
					driftDistance,
				};
			});
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Clock acceptance, retarget coalescing, source capture and driver replacement share one lighting generation and its mutable handoff.
		const updateTimeFx = Effect.fnUntraced(function* (
			next: GameTimeSchema.Type,
			simulationElapsedMs = 0,
			resumePending = false,
		) {
			const settings = readEnvironmentFn();
			const sameBasis =
				settings.lighting === targetProfile.lighting &&
				settings.transition?.from === targetProfile.transition?.from;
			const unchanged =
				sameBasis && settings.transition?.progress === targetProfile.transition?.progress;
			if (closed) return;
			const { clockJump, driftFrom, driftDistance } = yield* acceptClockFx(
				next,
				simulationElapsedMs,
				settings,
			);

			if (!resumePending && next === target && unchanged && simulationElapsedMs === 0) return;
			// A new plain command can arrive after canonical completion but before its last display tween settles.
			const retargeted =
				settings.transition !== undefined &&
				targetProfile.transition === undefined &&
				profile.transition !== undefined &&
				settings.lighting !== targetProfile.lighting;
			if (
				// biome-ignore lint/plugin/review-long-condition: A running animation accepts a deferred retarget only across continuous time, while the active handoff still owns the displayed source.
				animation !== undefined &&
				!clockJump &&
				(handoff !== undefined ||
					(profile !== targetProfile && (retargeted || pendingRetarget)))
			) {
				targetProfile = settings;
				target = next;
				pendingRetarget = true;
				return;
			}
			// A queued Tick resumes the clock; repeating a handoff would pulse MAX-composited shadows.
			const crossfade = (resumePending && !sameBasis) || retargeted || clockJump;
			const driftOnly =
				!crossfade &&
				unchanged &&
				(settings.lighting?.phases.length ?? 0) < 2 &&
				!settings.lighting?.phases.some((phase) => (phase.frame.body?.strength ?? 0) > 0) &&
				settings.transition === undefined &&
				profile.transition === undefined;
			const snapshot = crossfade && handoff !== undefined;
			const sourceSampleFn = snapshot
				? captureAtmosphereLightingFn(sampleFn, capturePoints)
				: undefined;
			const fromBackground = snapshot ? yield* captureBackgroundFx(background) : background;
			if (snapshot) yield* field.captureFx;
			pendingRetarget = false;
			const driftTo = new Map(offsets);
			const fromProfile = profile;
			const fromVisible = visible;
			const finishing =
				profile.transition !== undefined &&
				settings.transition === undefined &&
				profile.lighting === settings.lighting;
			const replaced =
				settings.lighting !== targetProfile.lighting ||
				(!finishing && settings.transition?.from !== targetProfile.transition?.from);
			targetProfile = settings;
			target = next;
			const ownGeneration = ++generation;
			if (animation !== undefined) yield* animation.stopFx;
			animation = undefined;
			// biome-ignore lint/plugin/review-if-heavy-block: The guards advance separate clock and animation phases. Drift without offsets needs no replacement driver after the old one stops.
			if (driftOnly && offsets.size === 0) {
				visible = next;
				return;
			}
			const clockDistance = (next - visible + GameClock.DayMs) % GameClock.DayMs;
			const distance = clockJump ? 0 : clockDistance;
			const clockAtRest =
				clockDistance === 0 &&
				simulationElapsedMs === 0 &&
				settings.transition === undefined;
			if (!crossfade && (replaced || clockAtRest)) {
				profile = settings;
				visible = next;
				visibleOffsets = driftTo;
				handoff = undefined;
				yield* refreshFx;
				return;
			}
			const fromTime = clockJump ? next : visible;
			const fromProgress = profile.transition?.progress ?? 0;
			const interpolation = finishing ? profile.transition : settings.transition;
			const toProgress = finishing ? 1 : (settings.transition?.progress ?? 0);
			const span = distance === 0 ? 1 : distance;
			const tweenEnd = fromTime + span;
			// Establish the active handoff before the driver's first frame so an intervening Tick also coalesces.
			handoffBackground = fromBackground;
			handoff = crossfade
				? {
						from: fromProfile,
						sourceSampleFn,
						fromTime: fromVisible,
						to: settings,
						toTime: next,
						progress: 0,
					}
				: undefined;
			animation = yield* driver.startTweenFx({
				curve: {
					kind: "linear",
				},
				durationMs: clockJump ? 300 : 100,
				from: fromTime,
				to: tweenEnd,
				onCompleteFn: () => {
					if (closed || generation !== ownGeneration) return;
					animation = undefined;
					if (!pendingRetarget) return;
					pendingRetarget = false;
					targetProfile = profile;
					runSyncFn(updateTimeFx(target, 0, true));
				},
				onUpdateFn: (value) => {
					if (closed || generation !== ownGeneration) return;
					const progress =
						value === tweenEnd
							? 1
							: Math.max(0, Math.min(1, (value - fromTime) / span));
					// The committed clock owns exact authored cuts at the end of the handoff.
					visible =
						progress === 1 ? next : (fromTime + distance * progress) % GameClock.DayMs;
					visibleOffsets = crossfade
						? driftTo
						: new Map(
								[
									...driftFrom,
								].map(([periodMs, from]) => [
									periodMs,
									(from + (driftDistance.get(periodMs) ?? 0) * progress) % 1,
								]),
							);
					handoff =
						crossfade && progress < 1
							? {
									from: fromProfile,
									sourceSampleFn,
									fromTime: fromVisible,
									to: settings,
									toTime: next,
									progress,
								}
							: undefined;
					if (crossfade && progress < 1) profile = fromProfile;
					else if (progress === 1) profile = settings;
					else
						profile = {
							...settings,
							...(interpolation === undefined
								? {}
								: {
										transition: {
											...interpolation,
											progress:
												fromProgress +
												(toProgress - fromProgress) * progress,
										},
									}),
						};
					runSyncFn(
						driftOnly
							? refreshBackgroundFx.pipe(
									Effect.andThen(application.frames.invalidateFx),
								)
							: refreshFx,
					);
				},
			});
		}, Effect.uninterruptible);
		const setStaticTimeFx = (next: GameTimeSchema.Type) =>
			Effect.gen(function* () {
				if (closed) return;
				generation += 1;
				if (animation !== undefined) yield* animation.stopFx;
				animation = undefined;
				pendingRetarget = false;
				handoff = undefined;
				handoffBackground = [];
				offsets.clear();
				visibleOffsets.clear();
				profile = targetProfile = readEnvironmentFn();
				visible = target = next;
				yield* refreshFx;
			});
		const applyFrameFx = Effect.fnUntraced(function* (frame: GameSceneFrame) {
			if (closed) return;
			// Room reveal needs a settled destination; hint replay never decides clock continuity.
			yield* match(appliedClock)
				.with(
					{
						boardEpoch: frame.board.boardEpoch,
					},
					(clock) =>
						updateTimeFx(
							frame.timeOfDayMs,
							Math.max(0, frame.simulationStep - clock.simulationStep) *
								SimulationStepMs,
						),
				)
				.otherwise(() => setStaticTimeFx(frame.timeOfDayMs));
			appliedClock = {
				boardEpoch: frame.board.boardEpoch,
				simulationStep: frame.simulationStep,
			};
		}, Effect.uninterruptible);
		return {
			applyFrameFx,
			setStaticTimeFx,
			readFn: () => current,
			readBackgroundFn: () => background,
			isClockSettledFx: Effect.sync(() => animation === undefined),
			refreshFx,
			setTimeFx: (time) => updateTimeFx(time),
			closeFx,
		} satisfies BoardLighting;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
