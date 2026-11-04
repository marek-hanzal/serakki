import { Effect } from "effect";
import {
	CanvasTexture,
	Mesh,
	MeshBasicNodeMaterial,
	MultiplyBlending,
	PlaneGeometry,
} from "three/webgpu";
import { float, materialColor, materialOpacity, mix, texture, vec3 } from "three/tsl";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";
import { readSurfaceMaskShapesFn } from "~/game-scene/fn/readSurfaceMaskShapesFn";
import { createArtworkShadowTextureFx } from "~/tile-rendering/fx/createArtworkShadowTextureFx";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";

/** The authored exterior Board contact darkens only its decorative surroundings. */
export const createBoardOcclusionFx = Effect.fn("createBoardOcclusionFx")(function* ({
	application,
	readLayoutFn,
	readGeometryFn,
	readColorFn,
	readEnabledFn = () => true,
	enabled = true,
}: {
	readonly application: SceneApplication;
	readonly readLayoutFn: () => SurfaceLayout;
	readonly readGeometryFn: () => SpaceGeometry;
	readonly readColorFn: () => number;
	readonly readEnabledFn?: () => boolean;
	readonly enabled?: boolean;
}) {
	const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
	const material = new MeshBasicNodeMaterial({
		transparent: true,
		premultipliedAlpha: true,
		blending: MultiplyBlending,
		depthTest: false,
		depthWrite: false,
		toneMapped: false,
	});
	const mesh = new Mesh(new PlaneGeometry(1, 1), material);
	mesh.renderOrder = 1000;
	mesh.visible = false;
	application.backgroundScene.add(mesh);
	let mask: ArtworkShadowMask | undefined;
	let previous: SpaceGeometry | undefined;
	let previousLayout: SurfaceLayout | undefined;
	let closed = false;
	const prepareFx = Effect.gen(function* () {
		if (closed) return;
		const layout = readLayoutFn(),
			geometry = readGeometryFn(),
			color = readColorFn();
		mesh.visible = enabled && readEnabledFn() && color !== 0xffffff;
		if (!mesh.visible) return;
		if (
			previous?.width !== geometry.width ||
			previous.height !== geometry.height ||
			previous.mask !== geometry.mask ||
			previousLayout?.width !== layout.width ||
			previousLayout.height !== layout.height
		) {
			const ratio = Math.min(1, 512 / Math.max(layout.width, layout.height));
			const canvas = document.createElement("canvas");
			canvas.width = Math.max(1, Math.round(layout.width * ratio));
			canvas.height = Math.max(1, Math.round(layout.height * ratio));
			const context = canvas.getContext("2d");
			if (context === null)
				return yield* Effect.die(new Error("Board occlusion canvas is unavailable."));
			context.fillStyle = "white";
			for (const shape of readSurfaceMaskShapesFn({
				surface: layout,
				geometry,
			})) {
				context.beginPath();
				context.roundRect(
					(shape.x - layout.x) * ratio,
					(shape.y - layout.y) * ratio,
					shape.width * ratio,
					shape.height * ratio,
					shape.radius * ratio,
				);
				context.fill();
			}
			const source = new CanvasTexture(canvas);
			const baked = yield* createArtworkShadowTextureFx(source, {
				occlusionBlurScale: 0.25,
				occlusionFadeStart: 0.9,
			}).pipe(Effect.ensuring(Effect.sync(() => source.dispose())), Effect.orDie);
			baked.shadow.texture.dispose();
			mask?.texture.dispose();
			mask = baked.occlusion;
			mask.texture.flipY = false;
			mask.texture.needsUpdate = true;
			material.map = mask.texture;
			material.colorNode = mix(
				vec3(1),
				materialColor.rgb,
				texture(mask.texture).a.mul(materialOpacity),
			).pow(2.2);
			material.opacityNode = float(1);
			material.opacity = 0.8;
			material.needsUpdate = true;
			const spread = Math.max(layout.width, layout.height) * 0.005;
			mesh.scale.set(
				(layout.width + 2 * spread) * (1 + (2 * mask.padding) / mask.width),
				-(layout.height + 2 * spread) * (1 + (2 * mask.padding) / mask.height),
				1,
			);
			mesh.position.set(
				layout.x + layout.width / 2,
				-(layout.y + layout.height / 2 + Math.max(layout.width, layout.height) * 0.000625),
				0,
			);
			previous = geometry;
			previousLayout = layout;
		}
		material.color.setRGB(
			((color >> 16) & 255) / 255,
			((color >> 8) & 255) / 255,
			(color & 255) / 255,
		);
	});
	const removeFn = yield* application.frames.addBeforeRenderListenerFx(() =>
		runSyncFn(prepareFx),
	);
	const closeExitFx = yield* Effect.cached(
		Effect.sync(() => {
			closed = true;
			removeFn();
		})
			.pipe(
				Effect.ensuring(Effect.sync(() => mesh.removeFromParent())),
				Effect.ensuring(Effect.sync(() => mesh.geometry.dispose())),
				Effect.ensuring(Effect.sync(() => material.dispose())),
				Effect.ensuring(Effect.sync(() => mask?.texture.dispose())),
			)
			.pipe(Effect.exit, Effect.uninterruptible),
	);
	return {
		closeFx: closeExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	};
});
