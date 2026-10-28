import { Effect } from "effect";
import { CanvasSource, Rectangle, Texture } from "pixi.js";

/** Bakes one source-alpha shadow; its lease owner retains and destroys the resulting GPU source. */
export const createArtworkShadowTextureFx = Effect.fn("createArtworkShadowTextureFx")(
	(texture: Texture) =>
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
			const blur = Math.max(1, Math.max(width, height) * 0.011);
			const padding = Math.ceil(blur * 3);
			const silhouette = document.createElement("canvas");
			const shadow = document.createElement("canvas");
			silhouette.width = shadow.width = width + padding * 2;
			silhouette.height = shadow.height = height + padding * 2;
			const shape = silhouette.getContext("2d");
			const output = shadow.getContext("2d");
			if (shape === null || output === null)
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

			output.filter = `blur(${blur}px)`;
			output.drawImage(silhouette, 0, 0);
			output.filter = "none";
			const fade = output.createLinearGradient(0, padding, 0, padding + height);
			fade.addColorStop(0, "#00000000");
			fade.addColorStop(0.14, "#00000050");
			fade.addColorStop(0.44, "#000000ee");
			fade.addColorStop(1, "#000000ee");
			output.globalCompositeOperation = "destination-in";
			output.fillStyle = fade;
			output.fillRect(0, 0, shadow.width, shadow.height);

			// Keep a sharper contact edge at the foot, while the upper silhouette stays soft and faint.
			const contact = shape.createLinearGradient(0, padding, 0, padding + height);
			contact.addColorStop(0, "#00000000");
			contact.addColorStop(0.7, "#00000000");
			contact.addColorStop(1, "#00000080");
			shape.globalCompositeOperation = "destination-in";
			shape.fillStyle = contact;
			shape.fillRect(0, 0, silhouette.width, silhouette.height);
			output.globalCompositeOperation = "source-over";
			output.drawImage(silhouette, 0, 0);

			return new Texture({
				source: new CanvasSource({
					resource: shadow,
				}),
				orig: new Rectangle(0, 0, width, height),
				trim: new Rectangle(-padding, -padding, shadow.width, shadow.height),
			});
		}),
);
