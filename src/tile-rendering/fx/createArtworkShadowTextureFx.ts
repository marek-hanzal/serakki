import { Effect } from "effect";
import { CanvasTexture, LinearFilter, type Texture } from "three/webgpu";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";

export namespace createArtworkShadowTextureFx {
	export interface Options {
		readonly occlusionBlurScale?: number;
		readonly occlusionFadeStart?: number;
	}
	export interface Textures {
		readonly shadow: ArtworkShadowMask;
		readonly occlusion: ArtworkShadowMask;
	}
}

/** Shared alpha silhouettes preserve the tuned directional and contact appearance. */
export const createArtworkShadowTextureFx = Effect.fn("createArtworkShadowTextureFx")(
	(
		texture: Texture,
		{
			occlusionBlurScale = 1,
			occlusionFadeStart = 0,
		}: createArtworkShadowTextureFx.Options = {},
	) =>
		Effect.try((): createArtworkShadowTextureFx.Textures => {
			const image: unknown = texture.image;
			if (
				!(image instanceof HTMLImageElement) &&
				!(image instanceof HTMLCanvasElement) &&
				!(typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) &&
				!(typeof OffscreenCanvas !== "undefined" && image instanceof OffscreenCanvas)
			)
				throw new Error("Artwork shadow requires a decoded image or canvas.");
			const ratio = Math.min(1, 512 / Math.max(image.width, image.height));
			const width = Math.max(1, Math.round(image.width * ratio));
			const height = Math.max(1, Math.round(image.height * ratio));
			const maximumBlur = Math.max(1, Math.max(width, height) * 0.04);
			const maximumContactBlur = Math.max(1, maximumBlur * occlusionBlurScale);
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
				throw new Error("Artwork shadow canvas is unavailable.");
			shape.drawImage(image, padding, padding, width, height);
			shape.globalCompositeOperation = "source-in";
			shape.fillStyle = "white";
			shape.fillRect(0, 0, silhouette.width, silhouette.height);
			// Contact appearance is independent of the directional mask rebuilt below.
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
				occlusionFadeStart === 0 ? padding - maximumBlur * 2 : padding,
				0,
				padding + height * (1 - occlusionFadeStart),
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
			if (contact === null) throw new Error("Artwork contact-shadow canvas is unavailable.");
			contact.filter = `blur(${Math.max(1, Math.max(width, height) * 0.018 * occlusionBlurScale)}px)`;
			contact.globalCompositeOperation = "lighter";
			// Saturate the interior while preserving the baked upward fade and soft outer edge.
			contact.drawImage(output, 0, 0);
			contact.drawImage(output, 0, 0);
			// Share the soft penumbra across every source. Runtime MAX union keeps overlaps from darkening twice, without per-light blur targets.
			target.globalCompositeOperation = "source-over";
			target.clearRect(0, 0, output.width, output.height);
			target.filter = `blur(${Math.max(1, Math.max(width, height) * 0.018)}px)`;
			target.drawImage(silhouette, 0, 0);
			const shadowMask = new CanvasTexture(output);
			const contactMask = new CanvasTexture(occlusion);
			for (const mask of [
				shadowMask,
				contactMask,
			]) {
				mask.generateMipmaps = false;
				mask.minFilter = mask.magFilter = LinearFilter;
			}
			return {
				shadow: {
					texture: shadowMask,
					width,
					height,
					padding,
				},
				occlusion: {
					texture: contactMask,
					width,
					height,
					padding,
				},
			};
		}),
);
