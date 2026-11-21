import { Effect } from "effect";
import type { Quaternion } from "three/webgpu";
import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import type { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import { prepareTileActorFrameFx } from "~/tile-rendering/fx/prepareTileActorFrameFx";
import type { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { PointLight } from "~/lighting/type/PointLight";

export namespace prepareLightContributorsFx {
	/** One ready visible face at its ground anchor, in Board cells. */
	export interface Face {
		readonly visual: ActorVisual;
		readonly ownerId: string;
		readonly x: number;
		readonly y: number;
		readonly scale: number;
	}
}

const readActorDepthFn = (actor: TileActor) =>
	actor.container.position.x +
	actor.container.position.y +
	actor.container.position.z * Math.sqrt(2 / 3);

/** Prepares each visible actor's pose for this frame and collects the faces, light sources and shadow casters it contributes. */
export const prepareLightContributorsFx = Effect.fnUntraced(function* ({
	store,
	billboardQuaternion,
	shadows,
	cellSize,
	additionalSources,
}: {
	readonly store: Pick<MainActorStore, "actors" | "exitingActors">;
	readonly billboardQuaternion: Quaternion;
	readonly shadows: boolean;
	readonly cellSize: number;
	readonly additionalSources: readonly PointLight[];
}) {
	const sources: PointLight[] = [
		...additionalSources,
	];
	const casters: createLightFieldFx.Caster[] = [];
	const faces: prepareLightContributorsFx.Face[] = [];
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
					Number(left.container.position.z > 0) - Number(right.container.position.z > 0) ||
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
			billboardQuaternion,
			shadows,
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
			cellSize;
		const y =
			(actor.container.position.y +
				(actor.size * tileArtworkGroundAnchor - actor.grabOffset.y) *
					actor.container.scale.y) /
			cellSize;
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
				!shadows ||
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
				imageAnchorY: artwork === undefined ? 1 : 0.5 + artwork.centerY / artwork.size,
				imageTop: bounds?.top ?? 0,
				alpha: actor.opacity * visual.opacity * shadowContact,
				size: imageSize,
				primary: mask,
				offset: visual.item.lighting?.shadowOffset,
			});
		}
	}
	return {
		sources,
		casters,
		faces,
	};
});
