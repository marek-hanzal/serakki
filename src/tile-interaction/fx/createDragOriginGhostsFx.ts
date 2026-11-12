import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { boardStencil } from "~/tile-rendering/constant/boardStencil";
import { Effect } from "effect";
import {
	AddEquation,
	CustomBlending,
	EqualStencilFunc,
	OneFactor,
	OneMinusSrcAlphaFactor,
	Group,
	HalfFloatType,
	Mesh,
	MeshBasicNodeMaterial,
	PlaneGeometry,
	RenderTarget,
	Scene,
	Vector3,
	type Object3D,
} from "three/webgpu";
import { materialOpacity, texture, uv, vec2, vec4 } from "three/tsl";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { DragOriginGhosts } from "~/tile-interaction/type/DragOriginGhosts";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";

interface Ghost {
	readonly container: Group;
	readonly image: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
	readonly target: RenderTarget;
	readonly stopRefreshingFn: () => void;
	entrance: AnimationDriver.Control | null;
	exit: AnimationDriver.Control | null;
}

/** A bounded live bitmap survives retirement of the dragged actor's borrowed geometry and maps. */
export const createDragOriginGhostsFx = Effect.fn("createDragOriginGhostsFx")(function* ({
	application,
	surface,
}: {
	readonly application: SceneApplication;
	readonly surface: MainInteractionSurface;
}) {
	const driver = yield* AnimationDriver;
	const runSyncFn = Effect.runSyncWith(yield* Effect.context());
	const ghosts = new Map<TileActor, Ghost>();
	let closed = false;
	const destroyGhostFx = (ghost: Ghost) =>
		Effect.sync(() => ghost.stopRefreshingFn()).pipe(
			Effect.ensuring(Effect.suspend(() => ghost.entrance?.stopFx ?? Effect.void)),
			Effect.ensuring(Effect.suspend(() => ghost.exit?.stopFx ?? Effect.void)),
			Effect.ensuring(Effect.sync(() => ghost.container.removeFromParent())),
			Effect.ensuring(Effect.sync(() => ghost.container.clear())),
			Effect.ensuring(Effect.sync(() => ghost.image.geometry.dispose())),
			Effect.ensuring(Effect.sync(() => ghost.image.material.dispose())),
			Effect.ensuring(Effect.sync(() => ghost.target.dispose())),
		);
	const clearFx = Effect.gen(function* () {
		const active = [
			...ghosts.values(),
		];
		ghosts.clear();
		yield* active.reduce(
			(cleanupFx, ghost) => cleanupFx.pipe(Effect.ensuring(destroyGhostFx(ghost))),
			Effect.void,
		);
	});
	return {
		clearFx,
		beginFx: Effect.fn("DragOriginGhosts.beginFx")(function* (actor) {
			if (closed || actor.closed || actor.size <= 0) return;
			const pose = yield* surface.readActorPoseFx(actor.item);
			if (pose === null) return;
			const stale = ghosts.get(actor);
			if (stale !== undefined) {
				ghosts.delete(actor);
				yield* destroyGhostFx(stale);
			}
			const container = new Group();
			container.name = `DragOriginGhost:${actor.instanceId}`;
			container.position.set(
				pose.x + pose.size * tileArtworkGroundAnchor,
				pose.y + pose.size * tileArtworkGroundAnchor,
				0,
			);
			const target = new RenderTarget(
				Math.min(512, Math.max(1, Math.round(actor.size))),
				Math.min(512, Math.max(1, Math.round(actor.size))),
				{
					type: HalfFloatType,
				},
			);
			target.texture.generateMipmaps = false;
			const material = new MeshBasicNodeMaterial({
				fog: false,
				transparent: true,
				// Captured RGB is already premultiplied; keep additive alpha-zero energy through the fade.
				premultipliedAlpha: false,
				blending: CustomBlending,
				blendEquation: AddEquation,
				blendEquationAlpha: AddEquation,
				blendSrc: OneFactor,
				blendDst: OneMinusSrcAlphaFactor,
				blendSrcAlpha: OneFactor,
				blendDstAlpha: OneMinusSrcAlphaFactor,
				depthTest: false,
				depthWrite: false,
				// Clip the composed bitmap at its origin when it is drawn into the world.
				stencilWrite: true,
				stencilWriteMask: 0,
				stencilFuncMask: boardStencil.top,
				stencilRef: boardStencil.top,
				stencilFunc: EqualStencilFunc,
				toneMapped: false,
			});
			// WebGPU captures start at the top; the upright image plane's UV starts at the bottom.
			const pixels = texture(target.texture, vec2(uv().x, uv().y.oneMinus()));
			// The capture already contains premultiplied pixels and additive optical energy.
			material.fragmentNode = vec4(
				pixels.rgb.mul(materialOpacity),
				pixels.a.mul(materialOpacity),
			);
			material.opacity = 0;
			const image = new Mesh(new PlaneGeometry(1, 1).translate(0, 0.5, 0), material);
			// Optical pixels may extend below the feet; keep the bitmap above the floor and below Items.
			image.renderOrder = -1000;
			image.scale.set(pose.size, -pose.size, 1);
			image.quaternion.copy(application.billboardQuaternion);
			container.add(image);
			pose.layer.add(container);
			const captureScene = new Scene(),
				captureCamera = application.camera.clone(),
				foot = new Vector3(),
				corner = new Vector3();
			let captured: Group | undefined;
			const pairs = new Map<Object3D, Object3D>();
			let refreshing = true;
			const removeRefreshFn = yield* application.frames.addBeforeRenderListenerFx(() => {
				if (!refreshing || actor.closed) return;
				const nodes: Object3D[] = [];
				actor.container.traverse((node) => nodes.push(node));
				if (nodes.length !== pairs.size || nodes.some((node) => !pairs.has(node))) {
					captureScene.clear();
					pairs.clear();
					captured = actor.container.clone(true);
					const copies: Object3D[] = [];
					captured.traverse((node) => copies.push(node));
					for (const [index, source] of nodes.entries()) {
						const copy = copies[index];
						if (copy !== undefined) pairs.set(source, copy);
					}
					captureScene.add(captured);
				}
				for (const [source, copy] of pairs) {
					copy.position.copy(source.position);
					copy.quaternion.copy(source.quaternion);
					copy.scale.copy(source.scale);
					copy.visible = source.visible;
				}
				// This capture draws faces and optics together; optical-only erasers would cut out the face.
				for (const visual of actor.visuals) {
					const mask = pairs.get(visual.opticalOcclusion);
					if (mask !== undefined) mask.visible = false;
				}
				actor.container.updateWorldMatrix(true, true);
				actor.lifecycleLayer.getWorldPosition(foot);
				let left = Infinity,
					right = -Infinity,
					top = Infinity,
					bottom = -Infinity;
				actor.container.traverseVisible((node) => {
					if (!(node instanceof Mesh)) return;
					if (node.geometry.boundingBox === null) node.geometry.computeBoundingBox();
					const bounds = node.geometry.boundingBox;
					if (bounds === null || bounds.isEmpty()) return;
					for (const x of [
						bounds.min.x,
						bounds.max.x,
					])
						for (const y of [
							bounds.min.y,
							bounds.max.y,
						])
							for (const z of [
								bounds.min.z,
								bounds.max.z,
							]) {
								corner.set(x, y, z).applyMatrix4(node.matrixWorld);
								const point = application.projectFn({
									x: corner.x,
									y: -corner.y,
									z: corner.z,
								});
								left = Math.min(left, point.x);
								right = Math.max(right, point.x);
								top = Math.min(top, point.y);
								bottom = Math.max(bottom, point.y);
							}
				});
				if (!Number.isFinite(left)) return;
				if (captured !== undefined) {
					captured.matrixAutoUpdate = false;
					captured.matrix.copy(actor.container.matrixWorld);
					captured.matrixWorldNeedsUpdate = true;
				}
				const point = application.projectFn({
					x: foot.x,
					y: -foot.y,
					z: foot.z,
				});
				const span = Math.max(1, right - left, bottom - top) + 2;
				const centerX = (left + right) / 2,
					centerY = (top + bottom) / 2;
				const origin = application.unprojectFn(point);
				const imageBottom = application.unprojectFn({
					x: centerX,
					y: centerY + span / 2,
				});
				image.position.set(imageBottom.x - origin.x, imageBottom.y - origin.y, 0);
				image.scale.set(span / application.view.scale, -span / application.view.scale, 1);
				captureCamera.copy(application.camera);
				captureCamera.layers.enableAll();
				captureCamera.setViewOffset(
					application.screen.width,
					application.screen.height,
					centerX - span / 2,
					centerY - span / 2,
					span,
					span,
				);
				const renderer = application.renderer,
					previousTarget = renderer.getRenderTarget(),
					autoClear = renderer.autoClear;
				try {
					renderer.setRenderTarget(target);
					renderer.autoClear = true;
					renderer.render(captureScene, captureCamera);
				} finally {
					renderer.setRenderTarget(previousTarget);
					renderer.autoClear = autoClear;
				}
			});
			const ghost: Ghost = {
				container,
				image,
				target,
				stopRefreshingFn: () => {
					refreshing = false;
					removeRefreshFn();
				},
				entrance: null,
				exit: null,
			};
			ghosts.set(actor, ghost);
			container.scale.setScalar(0.88);
			ghost.entrance = yield* driver.startTweenFx({
				durationMs: 130,
				from: 0,
				to: 1,
				onUpdateFn: (progress) => {
					material.opacity = 0.24 * progress;
					container.scale.setScalar(0.88 + 0.12 * progress);
				},
			});
		}),
		settleFx: Effect.fn("DragOriginGhosts.settleFx")(function* (actor) {
			const ghost = ghosts.get(actor);
			if (ghost === undefined || ghost.exit !== null) return;
			yield* ghost.entrance?.stopFx ?? Effect.void;
			ghost.entrance = null;
			const alpha = ghost.image.material.opacity,
				scale = ghost.container.scale.x;
			ghost.exit = yield* driver.startTweenFx({
				durationMs: 150,
				from: 0,
				to: 1,
				onUpdateFn: (progress) => {
					ghost.image.material.opacity = alpha * (1 - progress);
					ghost.container.scale.setScalar(scale + 0.06 * progress);
				},
				onCompleteFn: () => {
					if (ghosts.get(actor) !== ghost) return;
					ghosts.delete(actor);
					runSyncFn(destroyGhostFx(ghost));
				},
			});
		}),
		closeFx: Effect.gen(function* () {
			if (closed) return;
			closed = true;
			yield* clearFx;
		}),
	} satisfies DragOriginGhosts;
});
