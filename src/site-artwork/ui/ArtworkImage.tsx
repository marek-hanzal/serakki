import { useCallback, useEffectEvent, useRef, useState, type ComponentProps } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Effect } from "effect";
import { decodeArtworkFx, watchArtworkDecodeFx } from "~/site-artwork/fx/decodeArtworkFx";
import { useLayoutEffect } from "@tanstack/react-router";
import { flushSync } from "react-dom";

type Props = ComponentProps<"img"> & {
	readonly src: string;
	readonly onReadyFn?: () => void;
};

/** Every replacement owns a fresh decode, including returning to a previously shown source. */
export function ArtworkImage(props: Props) {
	return (
		<DecodedArtworkImage
			key={props.src}
			{...props}
		/>
	);
}

function DecodedArtworkImage({ ref, onReadyFn, ...props }: Props) {
	const imageRef = useRef<HTMLImageElement>(null);
	const attachImageFn = useCallback(
		(image: HTMLImageElement | null) => {
			imageRef.current = image;
			if (typeof ref === "function") return ref(image);
			if (ref) ref.current = image;
		},
		[
			ref,
		],
	);
	const [reveal, setReveal] = useState<"pending" | "fade" | "page">("pending");
	const notifyReadyFn = useEffectEvent(() => onReadyFn?.());
	useLayoutEffect(() => {
		const image = imageRef.current;
		if (!image) return;
		let active = true;
		const stopWatchingFn = Effect.runSync(
			watchArtworkDecodeFx(image, () => {
				// Leave cached layout-effect delivery, then commit visibility before native capture.
				queueMicrotask(() => {
					if (!active) return;
					// A native page transition captures the final image and owns its fade.
					const pageTransition =
						window.CSS?.supports?.("selector(:active-view-transition)") &&
						document.documentElement.matches(":active-view-transition");
					flushSync(() => setReveal(pageTransition ? "page" : "fade"));
					notifyReadyFn();
				});
			}),
		);
		const revealFn = () => {
			void Effect.runPromise(decodeArtworkFx(image)).catch(() => {});
		};
		if (image.complete && image.naturalWidth > 0) revealFn();
		else
			image.addEventListener("load", revealFn, {
				once: true,
			});
		return () => {
			active = false;
			stopWatchingFn();
			image.removeEventListener("load", revealFn);
		};
	}, []);
	return (
		<img
			decoding="async"
			{...props}
			ref={attachImageFn}
			{...readDataUiFn({
				dataUi: "ArtworkImage",
				state: {
					ready: reveal !== "pending",
					fade: reveal === "fade",
				},
			})}
			fetchPriority={
				props.fetchPriority ??
				(props.loading === "lazy" && props.alt === "" ? "low" : undefined)
			}
		/>
	);
}
