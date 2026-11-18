import { useLayoutEffect } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useEffectEvent, useRef, useState, type Ref, type RefCallback } from "react";
import { flushSync } from "react-dom";

import { decodeArtworkFx } from "~web/site-artwork/fx/decodeArtworkFx";
import { watchArtworkDecodeFx } from "~web/site-artwork/fx/watchArtworkDecodeFx";

export namespace useArtworkImageController {
	export interface Props {
		readonly ref?: Ref<HTMLImageElement>;
		readonly onReadyFn?: () => void;
	}

	export interface Output {
		readonly attachImageFn: RefCallback<HTMLImageElement>;
		readonly reveal: "pending" | "fade" | "page";
	}
}

/** The src-keyed image owns one decode lifetime; reveal commits before native transition capture. */
export const useArtworkImageController = ({
	ref,
	onReadyFn,
}: useArtworkImageController.Props): useArtworkImageController.Output => {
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
					// The flush can also commit a queued source replacement and retire this image.
					if (active) notifyReadyFn();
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
	return {
		attachImageFn,
		reveal,
	};
};
