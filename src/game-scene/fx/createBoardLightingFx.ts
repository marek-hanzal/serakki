import { Effect, Exit, Scope } from "effect";
import { Matrix } from "pixi.js";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import type { BoardLighting } from "~/game-scene/service/BoardLighting";
import type { MainSurface } from "~/game-scene/service/MainSurface";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import type { PointLight } from "~/lighting/type/PointLight";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { readPointLightingFn } from "~/lighting/fn/readPointLightingFn";
import { updateActorOcclusionFx } from "~/tile-rendering/fx/updateActorOcclusionFx";

/** Owns bounded clock interpolation and the physical faces contributing to this Board's light field. */
export const createBoardLightingFx = Effect.fn("createBoardLightingFx")(function* ({
	time,
	readLightingFn,
	application,
	surface,
}: {
	readonly time: GameTimeSchema.Type;
	readonly readLightingFn: () => AtmosphereLightingSchema.Type | undefined;
	readonly application: PixiApplicationOwner;
	readonly surface: Pick<MainSurface, "lightingContainer" | "readLayoutFn">;
}) {
	const driver = yield* AnimationDriver;
	const store = yield* MainActorStore;
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const scope = yield* Scope.make();
	let visible = time;
	let target = time;
	let profile = readLightingFn();
	let current = readAtmosphereLightingFn(profile, time);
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
		const camera = new Matrix();
		const inverseCamera = new Matrix();
		const physical = new Matrix();
		const point = {
			x: 0,
			y: 0,
		};
		const refreshFx = Effect.gen(function* () {
			if (closed) return;
			current = readAtmosphereLightingFn(profile, visible);
			yield* application.frames.invalidateFx;
		});
		const readContributorsFx = Effect.fnUntraced(function* () {
			const layout = surface.readLayoutFn();
			application.stage.getGlobalTransform(camera, false);
			inverseCamera.copyFrom(camera).invert();
			const sources: PointLight[] = [];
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
				actor.lifecycleLayer.getGlobalTransform(physical, false).prepend(inverseCamera);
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
					index += 1;
					if (visual.textureState !== "ready" || !visual.container.visible) continue;
					const alpha = visual.primary.getGlobalAlpha(false);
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
							color: Number.parseInt(source.color.slice(1), 16),
							intensity: source.intensity * alpha,
						});
					if (visual.item.lighting?.shadow === false) continue;
					for (const [sprite, mask] of [
						[
							visual.primary,
							visual.primaryShadow,
						],
						[
							visual.composite,
							visual.compositeShadow,
						],
					] as const) {
						if (
							mask === visual.compositeShadow &&
							visual.item.compositeUrl === undefined
						)
							continue;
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
							alpha: sprite.getGlobalAlpha(false),
							size: sprite.width * scale,
							primary: mask.texture,
							offset: visual.item.lighting?.shadowOffset,
						});
					}
				}
			}
			return {
				layout,
				sources,
				casters,
				faces,
			};
		});
		const prepareFn = () => {
			if (closed) return;
			const { layout, sources, casters, faces } = runSyncFn(readContributorsFx());
			for (const { visual, x, y, ownerId } of faces) {
				const { contributions } = readPointLightingFn({
					x,
					y,
					sources,
					ambient: current.items,
					maxBrightness: current.maxBrightness,
				});
				const local = {
					red: 0,
					green: 0,
					blue: 0,
				};
				for (const { source, intensity } of contributions) {
					if (source.ownerId === ownerId) continue;
					const tint = source.itemTint;
					if (tint === undefined) continue;
					local.red += (((tint.color >> 16) & 255) / 255) * tint.intensity * intensity;
					local.green += (((tint.color >> 8) & 255) / 255) * tint.intensity * intensity;
					local.blue += ((tint.color & 255) / 255) * tint.intensity * intensity;
				}
				const self = visual.item.lighting?.source;
				if (self !== undefined) {
					const color = Number.parseInt(self.selfTint.color.slice(1), 16);
					local.red +=
						(((color >> 16) & 255) / 255) * self.selfTint.strength * self.intensity;
					local.green +=
						(((color >> 8) & 255) / 255) * self.selfTint.strength * self.intensity;
					local.blue += ((color & 255) / 255) * self.selfTint.strength * self.intensity;
				}
				const input = {
					local,
					ambient: current.items,
					maxBrightness: current.maxBrightness,
				};
				runSyncFn(visual.primaryLighting.updateFx(input));
				runSyncFn(visual.compositeLighting.updateFx(input));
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
					ambient: current.board,
					maxBrightness: current.maxBrightness,
					shadowCapacity: current.shadowCapacity,
					bodies: current.bodies,
				}),
			);
		};
		yield* Effect.acquireRelease(
			application.frames.addBeforeRenderListenerFx(prepareFn),
			(removeFn) => Effect.sync(removeFn),
		);
		yield* Effect.addFinalizer(() => Effect.suspend(() => animation?.stopFx ?? Effect.void));
		yield* refreshFx;
		return {
			readFn: () => current,
			refreshFx,
			setTimeFx: Effect.fnUntraced(function* (next: GameTimeSchema.Type) {
				const settings = readLightingFn();
				if (closed || (next === target && settings === profile)) return;
				const replaced = settings !== profile;
				profile = settings;
				target = next;
				const ownGeneration = ++generation;
				if (animation !== undefined) yield* animation.stopFx;
				animation = undefined;
				if (profile?.type !== "cycle" || replaced) {
					visible = next;
					yield* refreshFx;
					return;
				}
				const distance = (next - visible + 1440) % 1440;
				animation = yield* driver.startTweenFx({
					curve: {
						kind: "linear",
					},
					durationMs: 100,
					from: visible,
					to: visible + distance,
					onUpdateFn: (value) => {
						if (closed || generation !== ownGeneration) return;
						visible = value % 1440;
						runSyncFn(refreshFx);
					},
				});
			}),
			closeFx,
		} satisfies BoardLighting;
	}).pipe(
		Scope.provide(scope),
		Effect.onError(() => closeFx),
	);
});
