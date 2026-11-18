import { Cause, Effect, Exit } from "effect";
import { useEffect, useRef, useState, type RefObject } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";

export namespace useMaterialCatalogPreviewController {
	export type State =
		| {
				readonly status: "loading" | "failed";
		  }
		| {
				readonly status: "ready";
				readonly preview: createAtmospherePreviewFx.Runtime;
		  };
	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly state: State;
	}
}

/** The mounted catalog shares one GPU renderer; virtual cards own only copied pixels. */
export const useMaterialCatalogPreviewController =
	(): useMaterialCatalogPreviewController.Output => {
		const hostRef = useRef<HTMLDivElement>(null);
		const [state, setStateFn] = useState<useMaterialCatalogPreviewController.State>({
			status: "loading",
		});
		useEffect(() => {
			const host = hostRef.current;
			if (host === null) return;
			const controller = new AbortController();
			void RendererRuntime.runPromiseExit(
				Effect.scoped(
					Effect.gen(function* () {
						const preview = yield* Effect.acquireRelease(
							createAtmospherePreviewFx({
								host,
								layout: "item",
								reportFailureFn: () => {
									if (!controller.signal.aborted)
										setStateFn({
											status: "failed",
										});
								},
							}),
							(owner) => owner.closeFx,
							{
								interruptible: true,
							},
						);
						if (controller.signal.aborted) return;
						setStateFn({
							status: "ready",
							preview,
						});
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
					setStateFn({
						status: "failed",
					});
			});
			return () => controller.abort();
		}, []);
		return {
			hostRef,
			state,
		};
	};
