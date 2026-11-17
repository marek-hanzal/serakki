import type { CelestialLight } from "~/lighting/type/CelestialLight";
import type { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { isMatching, match, P } from "ts-pattern";
import { captureAtmosphereLightingFn } from "~/game-scene/fn/captureAtmosphereLightingFn";
import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { Effect, Exit, Scope } from "effect";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import type { BoardLighting } from "~/game-scene/service/BoardLighting";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import type { MainSurface } from "~/game-scene/service/MainSurface";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import type { PointLight } from "~/lighting/type/PointLight";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { prepareTileActorFrameFx } from "~/tile-rendering/fx/prepareTileActorFrameFx";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";

const readActorDepthFn = (actor: TileActor) =>
	actor.container.position.x +
	actor.container.position.y +
	actor.container.position.z * Math.sqrt(2 / 3);

const usesMaterialSurfaceFn = (
	material: MaterialSchema.Type | undefined,
	settings: ArtworkSurfaceLighting | undefined,
	transmission: ActorVisual["primaryTransmission"],
) =>
	match({
		material,
		settings,
		transmission,
	})
		.with(
			{
				material: {
					translucency: {
						strength: P.when((strength) => strength > 0),
					},
				},
				settings: {
					enabled: true,
				},
				transmission: P.not(undefined),
			},
			() => true,
		)
		.with(
			{
				material: P.not(undefined),
				settings: {
					enabled: true,
				},
			},
			({ material, settings }) =>
				!isMatching(
					{
						view: "lit",
					},
					settings,
				) ||
				match(material)
					.with(
						P.union(
							{
								normal: P.not(undefined),
							},
							{
								roughness: P.not(undefined),
							},
							{
								metallic: P.not(undefined),
							},
							{
								specular: P.not(undefined),
							},
							{
								selfLight: {
									strength: P.when((strength) => strength > 0),
								},
							},
						),
						() => true,
					)
					.otherwise(() => false),
		)
		.otherwise(() => false);

const celestialMaterialArcTiltDegrees = 80;

const readCelestialLightFn = (
	lighting: AtmosphereLighting,
	tiltDegrees: number,
): CelestialLight => {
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
			const tilt = (tiltDegrees * Math.PI) / 180;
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

const readCelestialSampleWithTiltFn = (
	lighting: AtmosphereLighting,
	tiltDegrees: number,
): captureAtmosphereLightingFn.Sample => ({
	lighting,
	get celestialLight() {
		return readCelestialLightFn(lighting, tiltDegrees);
	},
});

/** Owns bounded clock interpolation and the physical faces contributing to this Board's light field. */
export const createBoardLightingFx = Effect.fn("createBoardLightingFx")(function* ({
	time,
	readEnvironmentFn,
	application,
	surface,
	surfaceLighting,
	readAdditionalSourcesFn,
	readGraphicsSettingsFn = () => defaultGraphicsSettings,
	captureBackgroundFx = () => Effect.succeed([]),
	sourceIndex,
}: {
	readonly captureBackgroundFx?: (
		samples: readonly AtmosphereBackgroundSample[],
	) => Effect.Effect<readonly AtmosphereBackgroundSample[]>;
	readonly sourceIndex?: createLightSourceIndexFx.Owner;
	readonly time: GameTimeSchema.Type;
	readonly readEnvironmentFn: () => AtmosphereEnvironment;
	readonly application: SceneApplication;
	readonly surface: Pick<MainSurface, "ground" | "readLayoutFn">;
	readonly readGraphicsSettingsFn?: () => GraphicsSettingsSchema.Type;
	readonly readAdditionalSourcesFn?: () => readonly PointLight[];
	readonly surfaceLighting?: {
		readonly sources: createArtworkLightSourcesFx.Owner;
		readonly readSettingsFn: () => ArtworkSurfaceLighting;
	};
}) {
	const driver = yield* AnimationDriver;
	const store = yield* MainActorStore;
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const scope = yield* Scope.make();
	let materialArcTilt = celestialMaterialArcTiltDegrees;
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
	const initialSample = readCelestialSampleWithTiltFn(current, materialArcTilt);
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
				sourceIndex: sourceIndex?.frame,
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
					const period = sample.period ?? 0;
					if (period === 0) return sample;
					activePeriods.add(period);
					if (!offsets.has(period)) offsets.set(period, (target / (period * 60)) % 1);
					return {
						...sample,
						offset: visibleOffsets.get(period) ?? offsets.get(period) ?? 0,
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
				if (sample.period) activePeriods.add(sample.period);
			for (const period of offsets.keys())
				if (!activePeriods.has(period)) {
					offsets.delete(period);
					visibleOffsets.delete(period);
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
			const sampledTilt = materialArcTilt;
			const readCelestialSampleFn = (lighting: AtmosphereLighting) =>
				readCelestialSampleWithTiltFn(lighting, sampledTilt);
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
									const start = from.celestialLight;
									const end = readCelestialLightFn(targetSample, sampledTilt);
									const blendFn = (channel: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7) =>
										start[channel] + (end[channel] - start[channel]) * progress;
									return [
										blendFn(0),
										blendFn(1),
										blendFn(2),
										blendFn(3),
										blendFn(4),
										blendFn(5),
										blendFn(6),
										blendFn(7),
									];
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
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The actor walk derives faces, sources and casters from one prepared pose. Each membership check applies to a different optical contribution.
		const readContributorsFx = Effect.fnUntraced(function* () {
			const graphics = readGraphicsSettingsFn();
			const layout = surface.readLayoutFn();
			const sources: PointLight[] = [
				...(readAdditionalSourcesFn?.() ?? []),
			];
			const casters: createLightFieldFx.Caster[] = [];
			const faces: {
				visual: ActorVisual;
				ownerId: IdSchema.Type;
				x: number;
				y: number;
				scale: number;
			}[] = [];
			const actors = [
				...store.actors.values(),
				...store.exitingActors,
			];
			// Every face erases earlier optics; raised and held artwork keep their foreground priority.
			const drawOrders = new Map(
				actors
					.toSorted(
						(left, right) =>
							Number(left.dragging) - Number(right.dragging) ||
							Number(left.container.position.z > 0) -
								Number(right.container.position.z > 0) ||
							readActorDepthFn(left) - readActorDepthFn(right) ||
							left.container.id - right.container.id,
					)
					.map(
						(actor, index) =>
							[
								actor,
								index,
							] as const,
					),
			);
			for (const actor of actors) {
				if (actor.closed || !actor.container.visible || actor.size <= 0) continue;
				yield* prepareTileActorFrameFx({
					actor,
					billboardQuaternion: application.billboardQuaternion,
					shadows: graphics.shadows,
					drawOrder: drawOrders.get(actor),
				});
				const scale = actor.container.scale.x * actor.lifecycleLayer.scale.x;
				// Ground-projected silhouettes lose their grounding as the visible Item rises.
				const shadowContact = Math.max(
					0,
					1 - Math.max(0, actor.container.position.z) / (actor.size * 0.5),
				);
				const x =
					(actor.container.position.x +
						(actor.size * tileArtworkGroundAnchor - actor.grabOffset.x) *
							actor.container.scale.x) /
					layout.cellSize;
				const y =
					(actor.container.position.y +
						(actor.size * tileArtworkGroundAnchor - actor.grabOffset.y) *
							actor.container.scale.y) /
					layout.cellSize;
				for (const visual of actor.visuals) {
					if (visual.textureState !== "ready" || !visual.container.visible) continue;
					// Lifecycle and face replacement are physical; assistance/drop dimming is cosmetic.
					const alpha = actor.opacity * visual.opacity;
					if (alpha <= 0) continue;
					faces.push({
						ownerId: actor.instanceId,
						visual,
						x,
						y,
						scale,
					});
					const source = visual.item.lighting?.source;
					if (source !== undefined && source.intensity > 0)
						sources.push({
							ownerId: actor.instanceId,
							x,
							y,
							surfaceLift: 0.5 * Math.max(0, Math.min(1, actor.dragOcclusion)),
							itemTint: {
								color: Number.parseInt(source.itemTint.color.slice(1), 16),
								intensity: source.itemTint.strength,
							},
							radius: source.radius,
							falloff: source.falloff,
							saturation: source.saturation,
							color: Number.parseInt(source.color.slice(1), 16),
							intensity: source.intensity * alpha,
						});
					// Switch cast membership once per assistance transition; fading caster alpha
					// would invalidate every source's cached light field on every animation frame.
					if (
						actor.assistanceOpacity < 1 ||
						shadowContact <= 0 ||
						!graphics.shadows ||
						visual.item.lighting?.shadow === false
					)
						continue;
					const mask = visual.shadowMask;
					if (mask === undefined) continue;
					const artwork = visual.artworkLayout;
					const imageSize = (artwork?.size ?? visual.size) * scale;
					const bounds = visual.alphaBounds;

					casters.push({
						key: mask,
						ownerId: actor.instanceId,
						x,
						y,
						imageAnchorX: 0.5,
						// The base-canvas foot can lie outside the scaled image; its center stays fixed.
						imageAnchorY:
							artwork === undefined ? 1 : 0.5 + artwork.centerY / artwork.size,
						imageTop: bounds?.top ?? 0,
						alpha: actor.opacity * visual.opacity * shadowContact,
						size: imageSize,
						primary: mask,
						offset: visual.item.lighting?.shadowOffset,
					});
				}
			}
			return {
				graphics,
				layout,
				sources,
				casters,
				faces,
			};
		});
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One frame samples illumination, admits material inputs and publishes the corresponding visual and caster updates in order.
		const prepareFn = () => {
			if (closed) return;
			clearSamplesFn();
			const { graphics, layout, sources, casters, faces } = runSyncFn(readContributorsFx());
			capturePoints = [
				...faces,
				...casters,
			].map(({ x, y }) => ({
				x: (x * layout.cellSize - layout.x) / layout.width,
				y: (y * layout.cellSize - layout.y) / layout.height,
			}));
			const readSampleFn = sampleFn;
			runSyncFn(
				sourceIndex?.updateFx(sources, {
					x: layout.x / layout.cellSize,
					y: layout.y / layout.cellSize,
					width: layout.width / layout.cellSize,
					height: layout.height / layout.cellSize,
				}) ?? Effect.void,
			);
			const surfaceSettings = graphics.advancedMaterials
				? surfaceLighting?.readSettingsFn()
				: undefined;
			const artworkSources =
				surfaceLighting !== undefined &&
				faces.some(
					({ visual }) =>
						!visual.advancedMapsPending &&
						usesMaterialSurfaceFn(
							visual.item.material.definition,
							surfaceSettings,
							visual.primaryTransmission,
						),
				)
					? runSyncFn(surfaceLighting.sources.updateFx(sources))
					: undefined;
			const artworkSurface = match({
				sources: artworkSources,
				settings: surfaceSettings,
			})
				.with(
					{
						sources: P.not(undefined),
						settings: P.not(undefined),
					},
					(surface) => surface,
				)
				.otherwise(() => undefined);
			for (const { visual, x, y, ownerId, scale } of faces) {
				const sample = readSampleFn(
					(x * layout.cellSize - layout.x) / layout.width,
					(y * layout.cellSize - layout.y) / layout.height,
				);
				const illumination = sample.lighting;
				const local = {
					red: 0,
					green: 0,
					blue: 0,
				};
				let saturation = illumination.saturation;
				const definition = visual.item.material.definition;
				const useArtworkSurface =
					artworkSurface !== undefined &&
					!visual.advancedMapsPending &&
					usesMaterialSurfaceFn(
						definition,
						artworkSurface.settings,
						visual.primaryTransmission,
					);
				if (!useArtworkSurface) {
					const lighting = readPointLightingFn({
						x,
						y,
						sources,
						ambient: illumination.items,
						saturation,
					});
					saturation = lighting.saturation;
					for (const { source, intensity } of lighting.contributions) {
						if (source.ownerId === ownerId || source.itemTint === undefined) continue;
						const light = readLightRadianceFn({
							color: source.itemTint.color,
							intensity: source.itemTint.intensity * intensity,
						});
						local.red += light.red;
						local.green += light.green;
						local.blue += light.blue;
					}
				}
				const input = {
					local,
					ambient: illumination.items,
					saturation,
					maxBrightness: illumination.maxBrightness,
				};
				const normal = visual.primaryNormal;
				const packed = visual.primarySurface;
				const emissive = visual.primaryEmissive;
				const bloom = visual.primaryBloom;
				const owner = visual.primaryLighting;
				const glowOwner = visual.primaryGlow;
				const glowTexture = visual.primaryGlowTexture;
				const glowBloom = visual.primaryGlowBloom;
				runSyncFn(
					glowOwner?.updateFx({
						glow: definition.glow,
						texture: glowTexture,
						bloom: glowBloom,
						size: visual.size,
					}) ?? Effect.void,
				);
				if (!useArtworkSurface) {
					runSyncFn(
						owner.updateFx({
							...input,
							material: definition,
							emissive,
							bloom,
						}),
					);
					continue;
				}
				const imageSpan =
					((visual.artworkLayout?.size ?? visual.size) * scale) / layout.cellSize;
				const imageOffsetX = (visual.primary.position.x * scale) / layout.cellSize;
				const imageOffsetY = (visual.primary.position.y * scale) / layout.cellSize;
				// Mini-PBR samples a camera-facing image in authored Board coordinates.
				// Its horizontal and downward image axes use the same ground inverse as pointer input.
				const axisX: [
					number,
					number,
				] = [
					imageSpan * Math.SQRT1_2,
					-imageSpan * Math.SQRT1_2,
				];
				const axisY: [
					number,
					number,
				] = [
					imageSpan * Math.SQRT2,
					imageSpan * Math.SQRT2,
				];

				runSyncFn(
					owner.updateFx({
						...input,
						material: definition,
						emissive,
						bloom,
						surface: {
							sourceIndex: sourceIndex?.frame,
							normal,
							transmission: visual.primaryTransmission,
							surface: packed,
							lights: artworkSurface.sources,
							settings: artworkSurface.settings,
							celestialLight: sample.celestialLight,
							material: definition,
							emissive,
							ambientSaturation: illumination.saturation,
							owner: artworkSurface.sources.owners.get(ownerId) ?? -1,
							origin: [
								x +
									Math.SQRT1_2 * imageOffsetX -
									Math.SQRT2 * imageOffsetY -
									imageSpan * (Math.SQRT1_2 / 2 + Math.SQRT2),
								y -
									Math.SQRT1_2 * imageOffsetX -
									Math.SQRT2 * imageOffsetY -
									imageSpan * (-Math.SQRT1_2 / 2 + Math.SQRT2),
							],
							axisX,
							axisY,
						},
					}),
				);
			}
			runSyncFn(
				field.updateFx({
					cellSize: layout.cellSize,
					board: {
						x: layout.x,
						y: layout.y,
						width: layout.width,
						height: layout.height,
					},
					sources,
					casters,
					lighting: {
						shadowProgress:
							handoff?.sourceSampleFn === undefined ? undefined : handoff.progress,
						ground,
						size: fieldSize,
						sampleFn: (x, y) => readSampleFn(x, y).lighting,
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
				}),
			);
			runSyncFn(
				application.atmosphereFog.updateFx(
					fogField === undefined
						? undefined
						: {
								field: fogField,
								fieldSize,
								height: fogHeight,
								board: layout,
								sources: field.sourceTexture,
								sourceCount: sources.length,
								sourceVersion: field.readSourceVersionFn(),
							},
				),
			);
			runSyncFn(
				application.atmosphereBloom.updateFx({
					field: field.atmosphere,
					fieldSize,
					board: layout,
					view: application.view,
					width: application.screen.width,
					height: application.screen.height,
					enabled: bloomEnabled,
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
					const period = sample.period ?? 0;
					if (period > 0 && !offsets.has(period))
						offsets.set(period, (target / (period * 60)) % 1);
				}
				const driftFrom = new Map(visibleOffsets);
				const driftDistance = new Map<number, number>();
				for (const [period, offset] of offsets) {
					const nextOffset = clockJump
						? (next / (period * 60)) % 1
						: (offset + (steps * advanceGameTimeFn(0)) / (period * 60)) % 1;
					const from = driftFrom.get(period) ?? offset;
					driftFrom.set(period, from);
					driftDistance.set(period, (nextOffset - from + 1) % 1);
					offsets.set(period, nextOffset);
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
			const clockDistance = (next - visible + 1440) % 1440;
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
					// The committed minute owns exact authored cuts at the end of the handoff.
					visible = progress === 1 ? next : (fromTime + distance * progress) % 1440;
					visibleOffsets = crossfade
						? driftTo
						: new Map(
								[
									...driftFrom,
								].map(([period, from]) => [
									period,
									(from + (driftDistance.get(period) ?? 0) * progress) % 1,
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
							frame.worldTime,
							Math.max(0, frame.simulationStep - clock.simulationStep) *
								SimulationStepMs,
						),
				)
				.otherwise(() => setStaticTimeFx(frame.worldTime));
			appliedClock = {
				boardEpoch: frame.board.boardEpoch,
				simulationStep: frame.simulationStep,
			};
		}, Effect.uninterruptible);
		return {
			applyFrameFx,
			setCelestialMaterialArcTiltFx: (degrees: number) =>
				Effect.gen(function* () {
					if (closed || !Number.isFinite(degrees) || degrees < 0 || degrees > 180) return;
					materialArcTilt = degrees;
					yield* refreshFx;
				}),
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
