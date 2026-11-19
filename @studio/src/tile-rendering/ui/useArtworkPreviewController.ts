import { Cause, Effect, Exit } from "effect";
import { useEffect, useRef, useState } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createArtworkPreviewFx } from "~studio/tile-rendering/fx/createArtworkPreviewFx";

export namespace useArtworkPreviewController {
	export interface Props extends createArtworkPreviewFx.Artwork {}
	export interface Output {
		readonly hostRef: React.RefObject<HTMLDivElement | null>;
		readonly failed: boolean;
	}
}

/** Owns one supervised preview mount and interrupts superseded resource loads. */
export const useArtworkPreviewController = (
	props: useArtworkPreviewController.Props,
): useArtworkPreviewController.Output => {
	const hostRef = useRef<HTMLDivElement>(null);
	const [runtime, setRuntimeFn] = useState<createArtworkPreviewFx.Runtime>();
	const [failed, setFailedFn] = useState(false);
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
		setFailedFn(false);
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const preview = yield* createArtworkPreviewFx({
						host,
						reportFailureFn: () => {
							if (!controller.signal.aborted) setFailedFn(true);
						},
					});
					if (controller.signal.aborted) return;
					setRuntimeFn(preview);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (
				!controller.signal.aborted &&
				Exit.isFailure(exit) &&
				!Cause.hasInterruptsOnly(exit.cause)
			)
				setFailedFn(true);
		});
		return () => {
			controller.abort();
			setRuntimeFn(undefined);
		};
	}, []);
	const { material, scale, lighting, atmosphere, lights } = props;
	useEffect(() => {
		if (runtime === undefined) return;
		const controller = new AbortController();
		setFailedFn(false);
		void RendererRuntime.runPromiseExit(
			runtime.updateFx({
				material,
				scale,
				lighting,
				atmosphere,
				lights,
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (
				!controller.signal.aborted &&
				Exit.isFailure(exit) &&
				!Cause.hasInterruptsOnly(exit.cause)
			)
				setFailedFn(true);
		});
		return () => controller.abort();
	}, [
		material,
		lighting,
		atmosphere,
		lights,
		runtime,
		scale,
	]);
	return {
		hostRef,
		failed,
	};
};
