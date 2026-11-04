import { Effect } from "effect";
import { Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from "three/webgpu";
import { fwidth, materialColor, materialOpacity, mix, step, uv } from "three/tsl";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { DropFeedback } from "~/game-scene/service/DropFeedback";

interface FeedbackLayer {
	readonly marker: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
	control: AnimationDriver.Control | null;
	generation: number;
}

/** Hover and drop share two retained ground markers; derivative widths stay readable through zoom. */
export const createDropFeedbackFx = Effect.fn("createDropFeedbackFx")(function* ({
	label,
}: {
	readonly label: string;
}) {
	const driver = yield* AnimationDriver;
	const container = new Group();
	container.name = label;
	const layers: FeedbackLayer[] = [
		0,
		1,
	].map(() => {
		const edge = uv().x.min(uv().x.oneMinus()).min(uv().y).min(uv().y.oneMinus());
		const pixels = edge.div(fwidth(edge).max(0.000001));
		const material = new MeshBasicNodeMaterial({
			fog: false,
			transparent: true,
			depthWrite: false,
			toneMapped: false,
			opacity: 0,
		});
		material.colorNode = materialColor.rgb.mul(mix(0.12, 1, step(1.25, pixels)));
		material.opacityNode = materialOpacity.mul(mix(1, 0.16, step(5, pixels)));
		const marker = new Mesh(new PlaneGeometry(1, 1), material);
		marker.renderOrder = -0.5;
		return {
			marker,
			control: null,
			generation: 0,
		};
	});
	for (const layer of layers) {
		layer.marker.visible = false;
		container.add(layer.marker);
	}
	let closed = false,
		index = 0,
		key: string | null = null;
	const stopFx = (layer: FeedbackLayer) =>
		Effect.gen(function* () {
			layer.generation++;
			const control = layer.control;
			layer.control = null;
			yield* control?.stopFx ?? Effect.void;
		});
	const animateFx = (layer: FeedbackLayer, to: number) =>
		Effect.gen(function* () {
			if (layer.control === null && layer.marker.material.opacity === to) return;
			yield* stopFx(layer);
			const generation = layer.generation;
			layer.control = yield* driver.startTweenFx({
				durationMs: to === 0 ? 180 : 130,
				from: layer.marker.material.opacity,
				to,
				onUpdateFn: (opacity) => {
					if (!closed && generation === layer.generation) {
						layer.marker.material.opacity = opacity;
						layer.marker.visible = opacity > 0;
					}
				},
			});
		});
	const clearFx = Effect.suspend(() => {
		key = null;
		return layers.reduce(
			(cleanupFx, layer) =>
				cleanupFx.pipe(
					Effect.ensuring(
						stopFx(layer).pipe(
							Effect.ensuring(
								Effect.sync(() => {
									layer.marker.material.opacity = 0;
									layer.marker.visible = false;
								}),
							),
						),
					),
				),
			Effect.void,
		);
	});
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
		}).pipe(
			Effect.ensuring(clearFx),
			Effect.ensuring(Effect.sync(() => container.removeFromParent())),
			Effect.ensuring(
				Effect.suspend(() =>
					layers.reduce(
						(cleanupFx, layer) =>
							cleanupFx.pipe(
								Effect.ensuring(Effect.sync(() => layer.marker.geometry.dispose())),
								Effect.ensuring(Effect.sync(() => layer.marker.material.dispose())),
							),
						Effect.void,
					),
				),
			),
			Effect.ensuring(Effect.sync(() => container.clear())),
			Effect.exit,
			Effect.uninterruptible,
		),
	);
	return {
		container,
		clearFx,
		renderFx: Effect.fn("DropFeedback.renderFx")(function* ({ color, slot, surface }) {
			if (closed) return;
			if (slot === null || surface === null) {
				if (key === null) return;
				key = null;
				for (const layer of layers) yield* animateFx(layer, 0);
				return;
			}
			const nextKey = JSON.stringify([
				color,
				slot.x,
				slot.y,
				surface,
			]);
			if (key === nextKey) return;
			const outgoing = layers[index]!;
			index = 1 - index;
			const incoming = layers[index]!;
			key = nextKey;
			yield* stopFx(incoming);
			const x = surface.x + slot.x * surface.cellSize,
				y = surface.y + slot.y * surface.cellSize,
				size = surface.cellSize;
			incoming.marker.position.set(x + size / 2, y + size / 2, 1);
			incoming.marker.scale.set(size, size, 1);
			incoming.marker.material.color.setHex(color);
			incoming.marker.material.opacity = 0;
			yield* animateFx(outgoing, 0);
			yield* animateFx(incoming, 1);
		}),
		closeFx: closeExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	} satisfies DropFeedback;
});
