import { Cause, Effect, Exit } from "effect";
import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

export namespace useMediaImageController {
	export interface Props {
		readonly src: MediaUrl;
		readonly onFailureFn?: () => void;
	}
	export interface Output {
		readonly imageRef: RefObject<HTMLImageElement | null>;
	}
}

/** The actual DOM load owns one renewable attempt; retirement removes its listeners and source. */
export const useMediaImageController = ({
	src,
	onFailureFn,
}: useMediaImageController.Props): useMediaImageController.Output => {
	const imageRef = useRef<HTMLImageElement>(null);
	const reportFailureFn = useEffectEvent(() => onFailureFn?.());
	useEffect(() => {
		const image = imageRef.current;
		if (image === null) return;
		const controller = new AbortController();
		const loadFx = useMediaUrlFx(src, (url) =>
			Effect.callback<void, Cause.UnknownError>((resumeFn) => {
				const cleanupFn = () => {
					image.removeEventListener("load", loadedFn);
					image.removeEventListener("error", failedFn);
				};
				const rejectReadFn = (cause: unknown) => {
					cleanupFn();
					const failure = new Cause.UnknownError(cause, "Media image load failed.");
					// Same-turn retirement must still cancel recovery before the lease continues.
					queueMicrotask(() => resumeFn(Effect.fail(failure)));
				};
				const loadedFn = () => {
					cleanupFn();
					// A mounted image may still be opened or saved through its object URL.
					if (!url.startsWith("blob:")) queueMicrotask(() => resumeFn(Effect.void));
				};
				const failedFn = () => rejectReadFn(new Error("Media image load failed."));
				try {
					image.addEventListener("load", loadedFn);
					image.addEventListener("error", failedFn);
					image.src = url;
				} catch (cause) {
					rejectReadFn(cause);
				}
				return Effect.sync(cleanupFn);
			}),
		);
		void RendererRuntime.runPromiseExit(loadFx, {
			signal: controller.signal,
		}).then((exit) => {
			if (
				!controller.signal.aborted &&
				Exit.isFailure(exit) &&
				!Cause.hasInterrupts(exit.cause)
			)
				reportFailureFn();
		});
		return () => {
			image.removeAttribute("src");
			controller.abort();
		};
	}, [
		src,
	]);
	return {
		imageRef,
	};
};
