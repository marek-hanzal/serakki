import { Effect } from "effect";
import {
	CanvasTexture,
	LinearFilter,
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
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";

/** Blurs the Board silhouette, already at most 512 px, into a padded contact-occlusion texture. */
const bakeOcclusionMaskFx = (source: HTMLCanvasElement) =>
	Effect.try((): ArtworkShadowMask => {
		const blurScale = 0.25;
		const fadeStartFromBottom = 0.9;
		const { width, height } = source;
		const maximumBlur = Math.max(1, Math.max(width, height) * 0.04);
		const maximumContactBlur = Math.max(1, maximumBlur * blurScale);
		const padding = Math.ceil(maximumBlur * 3);
		const silhouette = document.createElement("canvas");
		const output = document.createElement("canvas");
		const layer = document.createElement("canvas");
		silhouette.width = output.width = layer.width = width + padding * 2;
		silhouette.height = output.height = layer.height = height + padding * 2;
		const shape = silhouette.getContext("2d");
		const pass = layer.getContext("2d");
		const target = output.getContext("2d");
		if (shape === null || pass === null || target === null)
			throw new Error("Board occlusion canvas is unavailable.");
		shape.drawImage(source, padding, padding, width, height);
		shape.globalCompositeOperation = "source-in";
		shape.fillStyle = "white";
		shape.fillRect(0, 0, silhouette.width, silhouette.height);
		target.globalCompositeOperation = "lighter";
		for (const [index, blur] of [
			maximumContactBlur,
			Math.max(1, maximumContactBlur * 0.3),
			1,
		].entries()) {
			pass.globalCompositeOperation = "source-over";
			pass.clearRect(0, 0, layer.width, layer.height);
			pass.filter = `blur(${blur}px)`;
			pass.drawImage(silhouette, 0, 0);
			pass.filter = "none";
			const weight = pass.createLinearGradient(0, padding, 0, padding + height);
			weight.addColorStop(0, index === 0 ? "white" : "#FFFFFF00");
			weight.addColorStop(0.55, index === 1 ? "white" : "#FFFFFF00");
			weight.addColorStop(1, index === 2 ? "white" : "#FFFFFF00");
			pass.globalCompositeOperation = "destination-in";
			pass.fillStyle = weight;
			pass.fillRect(0, 0, layer.width, layer.height);
			target.drawImage(layer, 0, 0);
		}
		const fade = target.createLinearGradient(
			0,
			padding,
			0,
			padding + height * (1 - fadeStartFromBottom),
		);
		for (let index = 0; index <= 32; index += 1) {
			const progress = index / 32;
			const smooth = progress * progress * (3 - 2 * progress);
			fade.addColorStop(progress, `rgba(255,255,255,${0.96 * smooth ** 1.2})`);
		}
		target.globalCompositeOperation = "destination-in";
		target.fillStyle = fade;
		target.fillRect(0, 0, output.width, output.height);

		const occlusion = document.createElement("canvas");
		occlusion.width = output.width;
		occlusion.height = output.height;
		const contact = occlusion.getContext("2d");
		if (contact === null) throw new Error("Board contact-shadow canvas is unavailable.");
		contact.filter = `blur(${Math.max(1, Math.max(width, height) * 0.018 * blurScale)}px)`;
		contact.globalCompositeOperation = "lighter";
		// Saturate the interior while preserving the baked upward fade and soft outer edge.
		contact.drawImage(output, 0, 0);
		contact.drawImage(output, 0, 0);
		const maskTexture = new CanvasTexture(occlusion);
		maskTexture.generateMipmaps = false;
		maskTexture.minFilter = maskTexture.magFilter = LinearFilter;
		return {
			texture: maskTexture,
			width,
			height,
			padding,
		};
	});

/** The authored exterior Board contact darkens only its decorative surroundings. */
export const createBoardOcclusionFx = Effect.fn("createBoardOcclusionFx")(function* ({
	application,
	readLayoutFn,
	readGeometryFn,
	readColorFn,
	readEnabledFn,
}: {
	readonly application: SceneApplication;
	readonly readLayoutFn: () => SurfaceLayout;
	readonly readGeometryFn: () => SpaceGeometry.Prepared;
	readonly readColorFn: () => number;
	readonly readEnabledFn: () => boolean;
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
	let previous: SpaceGeometry.Prepared | undefined;
	let previousLayout: SurfaceLayout | undefined;
	let closed = false;
	const prepareFx = Effect.gen(function* () {
		if (closed) return;
		const layout = readLayoutFn(),
			geometry = readGeometryFn(),
			color = readColorFn();
		mesh.visible = readEnabledFn() && color !== 0xffffff;
		if (!mesh.visible) return;
		const changedMask =
			previous?.width !== geometry.width ||
			previous.height !== geometry.height ||
			previous.mask !== geometry.mask;
		const changedLayout =
			previousLayout?.width !== layout.width || previousLayout.height !== layout.height;
		if (changedMask || changedLayout) {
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
					shape.x * ratio,
					shape.y * ratio,
					shape.width * ratio,
					shape.height * ratio,
					shape.radius * ratio,
				);
				context.fill();
			}
			const nextMask = yield* bakeOcclusionMaskFx(canvas).pipe(Effect.orDie);
			mask?.texture.dispose();
			mask = nextMask;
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
				layout.width / 2,
				-(layout.height / 2 + Math.max(layout.width, layout.height) * 0.000625),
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
