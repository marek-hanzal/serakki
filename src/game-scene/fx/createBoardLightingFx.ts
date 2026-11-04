import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import { isMatching } from "ts-pattern";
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
import type { MainSurface } from "~/game-scene/service/MainSurface";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import type { PointLight } from "~/lighting/type/PointLight";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { updateActorOcclusionFx } from "~/tile-rendering/fx/updateActorOcclusionFx";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { AtmosphereBackgroundSample } from "~/atmosphere/type/AtmosphereBackgroundSample";

const usesMaterialSurfaceFn = (
	material: MaterialSchema.Type | undefined,
	settings: ArtworkSurfaceLighting | undefined,
) =>
	material !== undefined &&
	settings?.enabled === true &&
	(settings.view !== "lit" ||
		material.normal !== undefined ||
		material.roughness !== undefined ||
		material.metallic !== undefined ||
		material.specular !== undefined);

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
}: {
	readonly captureBackgroundFx?: (
		samples: readonly AtmosphereBackgroundSample[],
	) => Effect.Effect<readonly AtmosphereBackgroundSample[]>;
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
	let visible = time;
	let target = time;
	let profile = readEnvironmentFn();
	let targetProfile = profile;
	// Ordinary simulation receipts coalesce; a new assignment immediately replaces the visible handoff.
	let pendingRetarget = false;
	const offsets = new Map<number, number>();
	let visibleOffsets = new Map<number, number>();
	let handoffBackground: readonly AtmosphereBackgroundSample[] = [];
	let handoff:
		| {
				readonly from: AtmosphereEnvironment;
				readonly sourceSampleFn?: (x: number, y: number) => AtmosphereLighting;
				readonly fromTime: number;
				readonly to: AtmosphereEnvironment;
				readonly toTime: number;
				readonly progress: number;
		  }
		| undefined;
	let current = sampleAtmosphereEnvironmentFn(profile, time);
	let background = sampleAtmosphereBackgroundFn(profile, time);
	let bodyKey: readonly number[] = [];
	let sampledAspect = 1;
	let sampleFn = (x: number, y: number) =>
		sampleAtmosphereEnvironmentFn(profile, visible, {
			x,
			y,
			aspectRatio: surface.readLayoutFn().width / surface.readLayoutFn().height,
		});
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
		const refreshFx = Effect.gen(function* () {
			if (closed) return;
			const sampledProfile = profile,
				sampledTime = visible,
				sampledHandoff = handoff;
			const layout = surface.readLayoutFn();
			sampledAspect = layout.width / layout.height;
			sampleFn = (x, y) => {
				const position = {
					x,
					y,
					aspectRatio: layout.width / layout.height,
				};
				if (sampledHandoff === undefined)
					return sampleAtmosphereEnvironmentFn(sampledProfile, sampledTime, position);
				const targetSample = sampleAtmosphereEnvironmentFn(
					sampledHandoff.to,
					sampledHandoff.toTime,
					position,
				);
				if (sampledHandoff.sourceSampleFn !== undefined)
					return {
						...blendAtmosphereLightingFn(
							sampledHandoff.sourceSampleFn(x, y),
							targetSample,
							sampledHandoff.progress,
						),
						bodies: targetSample.bodies,
					};
				return blendAtmosphereLightingFn(
					sampleAtmosphereEnvironmentFn(
						sampledHandoff.from,
						sampledHandoff.fromTime,
						position,
					),
					sampleAtmosphereEnvironmentFn(
						sampledHandoff.to,
						sampledHandoff.toTime,
						position,
					),
					sampledHandoff.progress,
				);
			};
			current = sampleFn(0.5, 0.5);
			yield* refreshBackgroundFx;
			// Two adjacent LUT planes share one upload: incident RGB/ceiling, then grading/shadow fill/bloom.
			const nextGround = new Float32Array(fieldSize * fieldSize * 8);
			let nextFog: Float32Array | undefined;
			fogHeight = 0;
			bloomEnabled = false;
			for (let y = 0; y < fieldSize; y++)
				for (let x = 0; x < fieldSize; x++) {
					const sample = sampleFn(x / (fieldSize - 1), y / (fieldSize - 1));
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
				...([
					profile.lighting,
					profile.transition?.from,
					...(profile.transition?.blend?.atmospheres.map(({ lighting }) => lighting) ??
						[]),
					profile.transition?.blend?.front?.from,
					profile.transition?.blend?.front?.to,
				].some(
					(lighting) =>
						isMatching(
							{
								type: "cycle",
							},
							lighting,
						) &&
						(lighting.day.body !== undefined || lighting.night.body !== undefined),
				)
					? [
							visible,
						]
					: []),
			];
			yield* application.frames.invalidateFx;
		});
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
			for (const actor of [
				...store.actors.values(),
				...store.exitingActors,
			]) {
				if (actor.closed || !actor.container.visible || actor.size <= 0) continue;
				yield* updateActorOcclusionFx(actor);
				const scale = actor.container.scale.x * actor.lifecycleLayer.scale.x;
				actor.lifecycleLayer.position.set(
					actor.size * tileArtworkGroundAnchor - actor.grabOffset.x,
					actor.size * tileArtworkGroundAnchor - actor.grabOffset.y,
					0,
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
				actor.progressBar.quaternion.copy(application.billboardQuaternion);
				actor.progressBar.scale.y = -Math.abs(actor.progressBar.scale.y);
				actor.progressBar.renderOrder = actor.dragging ? 20005 : 10000;
				actor.progressBar.material.opacity =
					actor.opacity * actor.assistanceOpacity * actor.feedbackOpacity;

				let index = 0;
				for (const visual of actor.visuals) {
					index += 1;
					visual.container.quaternion.copy(application.billboardQuaternion);
					visual.container.scale.y = -1;
					visual.primaryOcclusion.visible &&= graphics.shadows;
					visual.primary.visible = visual.textureState === "ready";
					// The existing foreground pass lifts a held image above all other Items without another target.
					visual.primary.layers.set(actor.dragging ? 1 : 0);
					visual.primary.renderOrder = actor.dragging ? 20000 : 0;
					visual.primary.material.depthTest = !actor.dragging;
					visual.primary.material.depthWrite = !actor.dragging;
					visual.badge.renderOrder = actor.dragging ? 20004 : 10000;
					visual.primary.material.opacity =
						actor.opacity *
						actor.assistanceOpacity *
						actor.feedbackOpacity *
						visual.opacity;
					visual.badge.material.opacity = visual.primary.material.opacity;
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
							id: `${actor.instanceId}:${index}`,
							ownerId: actor.instanceId,
							x,
							y,
							itemTint: {
								color: Number.parseInt(source.itemTint.color.slice(1), 16),
								intensity: source.itemTint.strength,
							},
							radius: source.radius,
							saturation: source.saturation,
							color: Number.parseInt(source.color.slice(1), 16),
							intensity: source.intensity * alpha,
						});
					// Switch cast membership once per assistance transition; fading caster alpha
					// would invalidate every source's cached light field on every animation frame.
					if (
						actor.assistanceOpacity < 1 ||
						!graphics.shadows ||
						visual.item.lighting?.shadow === false
					)
						continue;
					const mask = visual.shadowMask;
					if (mask === undefined) continue;
					const imageSize = (visual.artworkLayout?.size ?? visual.size) * scale;
					const imageOffsetX = visual.primary.position.x * scale;
					const imageOffsetY = visual.primary.position.y * scale;

					casters.push({
						key: mask,
						ownerId: actor.instanceId,
						x,
						y,
						imageX:
							x +
							(Math.SQRT1_2 * (imageOffsetX - imageSize) -
								Math.SQRT2 * imageOffsetY) /
								layout.cellSize,
						imageY:
							y +
							(-Math.SQRT1_2 * (imageOffsetX + imageSize) -
								Math.SQRT2 * imageOffsetY) /
								layout.cellSize,
						alpha: actor.opacity * visual.opacity,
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
		const prepareFn = () => {
			if (closed) return;
			const { graphics, layout, sources, casters, faces } = runSyncFn(readContributorsFx());
			capturePoints = [
				...faces,
				...casters,
			].map(({ x, y }) => ({
				x: (x * layout.cellSize - layout.x) / layout.width,
				y: (y * layout.cellSize - layout.y) / layout.height,
			}));
			if (sampledAspect !== layout.width / layout.height) runSyncFn(refreshFx);
			const surfaceSettings = graphics.advancedMaterials
				? surfaceLighting?.readSettingsFn()
				: undefined;
			const artworkSources =
				surfaceLighting !== undefined &&
				faces.some(({ visual }) =>
					usesMaterialSurfaceFn(visual.item.material.definition, surfaceSettings),
				)
					? runSyncFn(surfaceLighting.sources.updateFx(sources))
					: undefined;
			for (const { visual, x, y, ownerId, scale } of faces) {
				const illumination = sampleFn(
					(x * layout.cellSize - layout.x) / layout.width,
					(y * layout.cellSize - layout.y) / layout.height,
				);
				const local = {
					red: 0,
					green: 0,
					blue: 0,
				};
				let saturation = illumination.saturation;
				const definition = visual.item.material.definition;
				const needsFlatLighting =
					artworkSources === undefined ||
					!usesMaterialSurfaceFn(definition, surfaceSettings);
				if (needsFlatLighting) {
					const lighting = readPointLightingFn({
						x,
						y,
						sources,
						ambient: illumination.items,
						maxBrightness: illumination.maxBrightness,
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
						maxBrightness: illumination.maxBrightness,
					}) ?? Effect.void,
				);
				if (
					artworkSources === undefined ||
					surfaceSettings === undefined ||
					!usesMaterialSurfaceFn(definition, surfaceSettings)
				) {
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
							normal,
							surface: packed,
							lights: artworkSources,
							settings: surfaceSettings,
							material: definition,
							emissive,
							ambientSaturation: illumination.saturation,
							owner: artworkSources.owners.get(ownerId) ?? -1,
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
						sampleFn,
						bodyKey,
						policyKey: [
							handoff?.from,
							handoff?.to,
							handoff?.progress,
							profile.lighting,
							profile.transition?.from,
							profile.transition?.blend?.source,
							...(profile.transition?.blend?.atmospheres.map(
								({ lighting }) => lighting,
							) ?? []),
							profile.transition?.blend?.front?.from,
							profile.transition?.blend?.front?.to,
							profile.transition?.sweep,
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
		const setTimeFx = Effect.fnUntraced(function* (
			next: GameTimeSchema.Type,
			simulationElapsedMs = 0,
			forceHandoff = false,
		) {
			const settings = readEnvironmentFn();
			const unchanged =
				settings.lighting === targetProfile.lighting &&
				settings.transition?.from === targetProfile.transition?.from &&
				settings.transition?.blend?.source === targetProfile.transition?.blend?.source &&
				settings.transition?.progress === targetProfile.transition?.progress &&
				settings.transition?.sweep === targetProfile.transition?.sweep;
			if (closed) return;
			const { clockJump, driftFrom, driftDistance } = yield* acceptClockFx(
				next,
				simulationElapsedMs,
				settings,
			);

			if (!forceHandoff && next === target && unchanged && simulationElapsedMs === 0) return;
			// A new plain command can arrive after canonical completion but before its last display tween settles.
			const retargeted =
				(settings.transition?.blend !== undefined &&
					settings.transition.blend.source !== targetProfile.transition?.blend?.source) ||
				(settings.transition !== undefined &&
					targetProfile.transition === undefined &&
					profile.transition !== undefined &&
					settings.lighting !== targetProfile.lighting);
			if (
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
			const crossfade = forceHandoff || retargeted || clockJump;
			const driftOnly =
				!crossfade &&
				unchanged &&
				settings.lighting?.type !== "cycle" &&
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
				(!finishing &&
					(settings.transition?.from !== targetProfile.transition?.from ||
						settings.transition?.blend?.source !==
							targetProfile.transition?.blend?.source ||
						settings.transition?.sweep !== targetProfile.transition?.sweep));
			targetProfile = settings;
			target = next;
			const ownGeneration = ++generation;
			if (animation !== undefined) yield* animation.stopFx;
			animation = undefined;
			if (
				!crossfade &&
				offsets.size === 0 &&
				unchanged &&
				settings.lighting?.type !== "cycle" &&
				settings.transition === undefined &&
				profile.transition === undefined
			) {
				visible = next;
				return;
			}
			const clockDistance = (next - visible + 1440) % 1440;
			const distance = clockJump ? 0 : clockDistance;
			if (
				(!crossfade && replaced) ||
				(!crossfade &&
					clockDistance === 0 &&
					simulationElapsedMs === 0 &&
					settings.transition === undefined)
			) {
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
				to: fromTime + span,
				onCompleteFn: () => {
					if (closed || generation !== ownGeneration) return;
					animation = undefined;
					if (!pendingRetarget) return;
					pendingRetarget = false;
					targetProfile = profile;
					runSyncFn(setTimeFx(target, 0, true));
				},
				onUpdateFn: (value) => {
					if (closed || generation !== ownGeneration) return;
					const progress = Math.max(0, Math.min(1, (value - fromTime) / span));
					visible = (fromTime + distance * progress) % 1440;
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
		return {
			setStaticTimeFx,
			readFn: () => current,
			readBackgroundFn: () => background,
			refreshFx,
			setTimeFx,
			closeFx,
		} satisfies BoardLighting;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
