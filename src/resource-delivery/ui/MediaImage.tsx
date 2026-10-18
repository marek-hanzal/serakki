import { Cause, Effect, Exit } from "effect";
import { useEffect, useEffectEvent, useRef, type ComponentProps } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

interface Props extends Omit<ComponentProps<"img">, "src" | "ref" | "onError"> {
	readonly src: MediaUrl;
	readonly onFailureFn?: () => void;
}

/** The DOM load, including a deferred lazy image, owns one renewable read attempt. */
const SignedMediaImage = ({ src, onFailureFn, ...props }: Props) => {
	const ref = useRef<HTMLImageElement>(null);
	const reportFailureFn = useEffectEvent(() => onFailureFn?.());
	useEffect(() => {
		const image = ref.current;
		if (image === null) return;
		const controller = new AbortController();
		const loadFx = useMediaUrlFx(src, (url) =>
			Effect.tryPromise(
				(signal) =>
					new Promise<void>((resolve, reject) => {
						const cleanupFn = () => {
							image.removeEventListener("load", loadedFn);
							image.removeEventListener("error", failedFn);
							signal.removeEventListener("abort", abortedFn);
						};
						const loadedFn = () => {
							cleanupFn();
							resolve();
						};
						const failedFn = () => {
							cleanupFn();
							reject(new Error("Media image load failed."));
						};
						const abortedFn = () => {
							cleanupFn();
							reject(new Error("Media image load interrupted."));
						};
						image.addEventListener("load", loadedFn);
						image.addEventListener("error", failedFn);
						signal.addEventListener("abort", abortedFn, {
							once: true,
						});
						image.src = url;
					}),
			),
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
			controller.abort();
			image.removeAttribute("src");
		};
	}, [
		src,
	]);
	return (
		<img
			{...props}
			ref={ref}
		/>
	);
};

export const MediaImage = ({ src, onFailureFn, ...props }: Props) =>
	typeof src === "string" ? (
		<img
			{...props}
			src={src}
			onError={onFailureFn}
		/>
	) : (
		<SignedMediaImage
			{...props}
			src={src}
			onFailureFn={onFailureFn}
		/>
	);
