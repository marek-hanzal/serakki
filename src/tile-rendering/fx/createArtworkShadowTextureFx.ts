import { Effect } from "effect";
import { CanvasSource, Rectangle, Texture } from "pixi.js";

export namespace createArtworkShadowTextureFx {
	export interface Options {
		readonly occlusionBlurScale?: number;
		/** Height reached from the bottom before the contact shadow fades toward the top. */
		readonly occlusionFadeStart?: number;
	}

	export interface Textures {
		readonly shadow: Texture;
		readonly occlusion: Texture;
	}
}

/** Bakes one source-alpha shadow; its lease owner retains and destroys the resulting GPU source. */
export const createArtworkShadowTextureFx = Effect.fn("createArtworkShadowTextureFx")(
	(
		texture: Texture,
		{
			occlusionBlurScale = 1,
			occlusionFadeStart = 0,
		}: createArtworkShadowTextureFx.Options = {},
	) =>
		Effect.try(() => {
			const resource: unknown = texture.source.resource;
			if (
				!(resource instanceof HTMLImageElement) &&
				!(resource instanceof HTMLCanvasElement) &&
				!(typeof ImageBitmap !== "undefined" && resource instanceof ImageBitmap) &&
				!(typeof OffscreenCanvas !== "undefined" && resource instanceof OffscreenCanvas)
			) {
				throw new Error("Artwork shadow requires a decoded image or canvas.");
			}
			const ratio = Math.min(1, 512 / Math.max(texture.orig.width, texture.orig.height));
			const width = Math.max(1, Math.round(texture.orig.width * ratio));
			const height = Math.max(1, Math.round(texture.orig.height * ratio));
			const maximumBlur = Math.max(1, Math.max(width, height) * 0.04);
			const maximumContactBlur = Math.max(1, maximumBlur * occlusionBlurScale);
			const padding = Math.ceil(maximumBlur * 3);
			const silhouette = document.createElement("canvas");
			const shadow = document.createElement("canvas");
			const layer = document.createElement("canvas");
			silhouette.width = shadow.width = layer.width = width + padding * 2;
			silhouette.height = shadow.height = layer.height = height + padding * 2;
			const shape = silhouette.getContext("2d");
			const output = shadow.getContext("2d");
			const pass = layer.getContext("2d");
			if (shape === null || output === null || pass === null)
				throw new Error("Artwork shadow canvas is unavailable.");
			const frame = texture.frame;
			const resolution = texture.source.resolution;
			shape.drawImage(
				resource,
				frame.x * resolution,
				frame.y * resolution,
				frame.width * resolution,
				frame.height * resolution,
				padding + (texture.trim?.x ?? 0) * ratio,
				padding + (texture.trim?.y ?? 0) * ratio,
				frame.width * ratio,
				frame.height * ratio,
			);
			shape.globalCompositeOperation = "source-in";
			shape.fillStyle = "white";
			shape.fillRect(0, 0, silhouette.width, silhouette.height);

			// Contact appearance is independent of the directional mask rebuilt below.
			output.globalCompositeOperation = "lighter";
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
				output.drawImage(layer, 0, 0);
			}
			const fade = output.createLinearGradient(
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
			output.globalCompositeOperation = "destination-in";
			output.fillStyle = fade;
			output.fillRect(0, 0, shadow.width, shadow.height);

			const occlusion = document.createElement("canvas");
			occlusion.width = shadow.width;
			occlusion.height = shadow.height;
			const contact = occlusion.getContext("2d");
			if (contact === null) throw new Error("Artwork contact-shadow canvas is unavailable.");
			contact.filter = `blur(${Math.max(1, Math.max(width, height) * 0.018 * occlusionBlurScale)}px)`;
			contact.globalCompositeOperation = "lighter";
			// Saturate the interior while preserving the baked upward fade and soft outer edge.
			contact.drawImage(shadow, 0, 0);
			contact.drawImage(shadow, 0, 0);
			// Share the soft penumbra across every source. Runtime MAX union keeps overlaps from darkening twice, without per-light blur targets.
			output.globalCompositeOperation = "source-over";
			output.clearRect(0, 0, shadow.width, shadow.height);
			output.filter = `blur(${Math.max(1, Math.max(width, height) * 0.018)}px)`;
			output.drawImage(silhouette, 0, 0);
			const shadowTexture = new Texture({
				source: new CanvasSource({
					resource: shadow,
				}),
				orig: new Rectangle(0, 0, width, height),
				trim: new Rectangle(-padding, -padding, shadow.width, shadow.height),
			});
			const occlusionTexture = new Texture({
				source: new CanvasSource({
					resource: occlusion,
				}),
				orig: new Rectangle(0, 0, width, height),
				trim: new Rectangle(-padding, -padding, occlusion.width, occlusion.height),
			});
			return {
				shadow: shadowTexture,
				occlusion: occlusionTexture,
			} satisfies createArtworkShadowTextureFx.Textures;
		}),
);
