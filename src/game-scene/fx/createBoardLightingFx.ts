import { blendAtmosphereLightingFn } from "~/atmosphere/fn/blendAtmosphereLightingFn";
import { Effect, Exit, Scope } from "effect";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { Matrix, Texture, type Container } from "pixi.js";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { sampleAtmosphereBackgroundFn } from "~/atmosphere/fn/sampleAtmosphereBackgroundFn";
import type { BoardLighting } from "~/game-scene/service/BoardLighting";
import type { MainSurface } from "~/game-scene/service/MainSurface";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import { createAtmosphereBloomFx } from "~/tile-rendering/fx/createAtmosphereBloomFx";
import type { PointLight } from "~/lighting/type/PointLight";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";
import { updateActorOcclusionFx } from "~/tile-rendering/fx/updateActorOcclusionFx";
import type { ArtworkSurfaceLighting } from "~/tile-rendering/type/ArtworkSurfaceLighting";
import type { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";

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
}: {
	readonly time: GameTimeSchema.Type;
	readonly readEnvironmentFn: () => AtmosphereEnvironment;
	readonly application: PixiApplicationOwner;
	readonly surface: Pick<MainSurface, "lightingContainer" | "bloomContainer" | "readLayoutFn">;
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
	// One presentation tween has fixed endpoints; later commits coalesce in targetProfile.
	let pendingRetarget = false;
	let handoff:
		| {
				readonly from: AtmosphereEnvironment;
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
	let ground = new Float32Array(0);
	const fieldSize = 33;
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
				container: surface.lightingContainer,
			}),
			(field) => field.closeFx,
		);
		const bloom = yield* Effect.acquireRelease(
			createAtmosphereBloomFx({
				container: surface.bloomContainer,
				atmosphereSource: field.atmosphereSource,
			}),
			(owner) => owner.closeFx,
		);
		let bloomEnabled = false;
		const camera = new Matrix();
		const inverseCamera = new Matrix();
		const physical = new Matrix();
		const materialPose = new Matrix();
		const point = {
			x: 0,
			y: 0,
		};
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
				return sampledHandoff === undefined
					? sampleAtmosphereEnvironmentFn(sampledProfile, sampledTime, position)
					: blendAtmosphereLightingFn(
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
			background =
				sampledHandoff === undefined
					? sampleAtmosphereBackgroundFn(sampledProfile, sampledTime)
					: [
							...sampleAtmosphereBackgroundFn(
								sampledHandoff.from,
								sampledHandoff.fromTime,
							).map((sample) => ({
								...sample,
								weight: sample.weight * (1 - sampledHandoff.progress),
							})),
							...sampleAtmosphereBackgroundFn(
								sampledHandoff.to,
								sampledHandoff.toTime,
							).map((sample) => ({
								...sample,
								weight: sample.weight * sampledHandoff.progress,
							})),
						];
			// Two adjacent LUT planes share one upload: incident RGB/ceiling, then grading/shadow fill/bloom.
			const nextGround = new Float32Array(fieldSize * fieldSize * 8);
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
				}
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
						lighting?.type === "cycle" &&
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
			application.stage.getGlobalTransform(camera, false);
			inverseCamera.copyFrom(camera).invert();
			const sources: PointLight[] = [
				...(readAdditionalSourcesFn?.() ?? []),
			];
			const casters: createLightFieldFx.Caster[] = [];
			const faces: {
				visual: ActorVisual;
				ownerId: IdSchema.Type;
				x: number;
				y: number;
			}[] = [];
			for (const actor of [
				...store.actors.values(),
				...store.exitingActors,
			]) {
				if (actor.container.destroyed || !actor.container.visible || actor.size <= 0)
					continue;
				yield* updateActorOcclusionFx(actor);
				// Cosmetic hover/drop feedback does not move lights. Read transforms before Pixi's render update.
				// Cancelling camera matrices reintroduces floating-point jitter into static world positions.
				physical.identity();
				for (
					let current: Container | null = actor.lifecycleLayer;
					current !== null && current !== application.stage;
					current = current.parent
				) {
					current.updateLocalTransform();
					physical.prepend(current.localTransform);
				}
				physical.apply(
					{
						x: actor.size / 2,
						y: actor.size / 2,
					},
					point,
				);
				const x = point.x / layout.cellSize;
				const y = point.y / layout.cellSize;
				const scale = Math.hypot(physical.a, physical.b);
				let index = 0;
				for (const visual of actor.visuals) {
					visual.primaryOcclusion.renderable = graphics.shadows;
					index += 1;
					if (visual.textureState !== "ready" || !visual.container.visible) continue;
					// Lifecycle and face replacement are physical; assistance/drop dimming is cosmetic.
					const alpha =
						actor.container.alpha * visual.container.alpha * visual.primary.alpha;
					if (alpha <= 0) continue;
					faces.push({
						ownerId: actor.instanceId,
						visual,
						x,
						y,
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
						actor.lifecycleLayer.alpha < 1 ||
						!graphics.shadows ||
						visual.item.lighting?.shadow === false
					)
						continue;
					const sprite = visual.primary;
					const mask = visual.primaryShadow;
					physical.apply(
						{
							x: sprite.x + sprite.width / 2,
							y: sprite.y + sprite.height / 2,
						},
						point,
					);
					casters.push({
						key: mask,
						ownerId: actor.instanceId,
						x,
						y,
						imageX: point.x / layout.cellSize,
						imageY: point.y / layout.cellSize,
						alpha: actor.container.alpha * visual.container.alpha * sprite.alpha,
						size: sprite.width * scale,
						primary: mask.texture,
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
			for (const { visual, x, y, ownerId } of faces) {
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
				const sprite = visual.primary;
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
				sprite.getGlobalTransform(materialPose, false).prepend(inverseCamera);
				const { width, height } = sprite.texture.orig;
				const axisX: [
					number,
					number,
				] = [
					(materialPose.a * width) / layout.cellSize,
					(materialPose.b * width) / layout.cellSize,
				];
				const axisY: [
					number,
					number,
				] = [
					(materialPose.c * height) / layout.cellSize,
					(materialPose.d * height) / layout.cellSize,
				];
				runSyncFn(
					owner.updateFx({
						...input,
						material: definition,
						emissive,
						bloom,
						surface: {
							normal: normal ?? Texture.EMPTY,
							surface: packed ?? Texture.WHITE,
							lights: artworkSources,
							settings: surfaceSettings,
							material: definition,
							emissive,
							ambientSaturation: illumination.saturation,
							owner: artworkSources.owners.get(ownerId) ?? -1,
							origin: [
								materialPose.tx / layout.cellSize -
									sprite.anchor.x * axisX[0] -
									sprite.anchor.y * axisY[0],
								materialPose.ty / layout.cellSize -
									sprite.anchor.x * axisX[1] -
									sprite.anchor.y * axisY[1],
							],
							axisX,
							axisY,
						},
					}),
				);
			}
			runSyncFn(
				field.updateFx({
					width: application.app.screen.width,
					height: application.app.screen.height,
					resolution: application.app.renderer.resolution,
					cellSize: layout.cellSize,
					board: {
						x: layout.x,
						y: layout.y,
						width: layout.width,
						height: layout.height,
					},
					camera,
					sources,
					casters,
					lighting: {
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
				bloom.updateFx({
					width: application.app.screen.width,
					height: application.app.screen.height,
					board: layout,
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
		const setTimeFx = Effect.fnUntraced(function* (
			next: GameTimeSchema.Type,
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
			if (!forceHandoff && next === target && unchanged) return;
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
				profile !== targetProfile &&
				(retargeted || pendingRetarget || handoff !== undefined)
			) {
				targetProfile = settings;
				target = next;
				pendingRetarget = true;
				return;
			}
			const crossfade = forceHandoff || retargeted;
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
			const environmentMoving =
				finishing || settings.transition?.progress !== targetProfile.transition?.progress;
			targetProfile = settings;
			target = next;
			const ownGeneration = ++generation;
			if (animation !== undefined) yield* animation.stopFx;
			animation = undefined;
			if (
				unchanged &&
				settings.lighting?.type !== "cycle" &&
				settings.transition === undefined &&
				profile.transition === undefined
			) {
				visible = next;
				return;
			}
			const clockDistance = (next - visible + 1440) % 1440;
			const clockJump = clockDistance > 0.15;
			const distance = clockJump ? 0 : clockDistance;
			if (
				(!crossfade && replaced) ||
				(!crossfade && clockJump && !environmentMoving) ||
				(!crossfade && clockDistance === 0 && settings.transition === undefined)
			) {
				profile = settings;
				visible = next;
				yield* refreshFx;
				return;
			}
			const fromTime = clockJump ? next : visible;
			const fromProgress = profile.transition?.progress ?? 0;
			const interpolation = finishing ? profile.transition : settings.transition;
			const toProgress = finishing ? 1 : (settings.transition?.progress ?? 0);
			const span = distance === 0 ? 1 : distance;
			// Establish the active handoff before the driver's first frame so an intervening Tick also coalesces.
			handoff = crossfade
				? {
						from: fromProfile,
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
				durationMs: 100,
				from: fromTime,
				to: fromTime + span,
				onCompleteFn: () => {
					if (closed || generation !== ownGeneration) return;
					animation = undefined;
					if (!pendingRetarget) return;
					pendingRetarget = false;
					targetProfile = profile;
					runSyncFn(setTimeFx(target, true));
				},
				onUpdateFn: (value) => {
					if (closed || generation !== ownGeneration) return;
					const progress = Math.max(0, Math.min(1, (value - fromTime) / span));
					visible = (fromTime + distance * progress) % 1440;
					handoff =
						crossfade && progress < 1
							? {
									from: fromProfile,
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
					runSyncFn(refreshFx);
				},
			});
		});
		return {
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
