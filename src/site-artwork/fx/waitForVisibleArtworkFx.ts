import { Effect } from "effect";
import { decodeArtworkFx } from "./decodeArtworkFx";

/** Keep the old transition snapshot until the destination's visible illustrations are decoded. */
export const waitForVisibleArtworkFx = Effect.fn("waitForVisibleArtworkFx")(() =>
	Effect.suspend(() =>
		Effect.forEach(
			Array.from(document.querySelectorAll<HTMLImageElement>('img[data-ui="ArtworkImage"]')),
			(image) =>
				Effect.suspend(() => {
					const bounds = image.getBoundingClientRect();
					if (bounds.width === 0 || bounds.height === 0) return Effect.void;
					if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) return Effect.void;
					if (bounds.right <= 0 || bounds.left >= window.innerWidth) return Effect.void;
					// The transition pauses painting; visible lazy images must start without another frame.
					image.loading = "eager";
					// A failed illustration stays hidden; it must not reject an otherwise valid navigation.
					return decodeArtworkFx(image).pipe(Effect.ignore);
				}),
			{
				concurrency: "unbounded",
				discard: true,
			},
		),
	),
);
