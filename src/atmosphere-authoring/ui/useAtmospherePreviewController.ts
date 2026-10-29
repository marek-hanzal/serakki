import { Cause, Effect, Exit } from "effect";
import { useEffect, useRef, useState } from "react";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";
import { readTileActorVisualFx } from "~/tile-presentation/fx/readTileActorVisualFx";

export namespace useAtmospherePreviewController {
	export interface Props {
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly time: number;
		readonly items: readonly ItemSchema.Type[];
		readonly resources: ReadonlyMap<string, MediaUrl>;
	}
	export interface Output {
		readonly hostRef: React.RefObject<HTMLDivElement | null>;
		readonly failed: boolean;
	}
}

/** Supervises the canvas and its replaceable resource loads under one mount lifetime. */
export const useAtmospherePreviewController = ({
	lighting,
	time,
	items,
	resources,
}: useAtmospherePreviewController.Props): useAtmospherePreviewController.Output => {
	const hostRef = useRef<HTMLDivElement>(null);
	const [runtime, setRuntimeFn] = useState<createAtmospherePreviewFx.Runtime>();
	const [failed, setFailedFn] = useState(false);
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
		setFailedFn(false);
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const preview = yield* Effect.acquireRelease(
						createAtmospherePreviewFx({
							host,
							reportFailureFn: () => {
								if (!controller.signal.aborted) setFailedFn(true);
							},
						}),
						(owner) => owner.closeFx,
						{
							interruptible: true,
						},
					);
					if (controller.signal.aborted) return;
					setRuntimeFn(preview);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
				if (controller.signal.aborted)
					console.error("Atmosphere preview cleanup failed.", exit.cause);
				else setFailedFn(true);
			}
		});
		return () => {
			controller.abort();
			setRuntimeFn(undefined);
		};
	}, []);
	useEffect(() => {
		if (runtime === undefined) return;
		const controller = new AbortController();
		const getResourceUrlFn = (uid: string) => {
			const url = resources.get(uid);
			if (url === undefined) throw new Error(`Preview resource ${uid} is not ready.`);
			return url;
		};
		setFailedFn(false);
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const visuals = yield* Effect.forEach(items, (item) => {
					const ids = [
						...item.artwork.default,
						...(item.artwork.effect === undefined
							? []
							: [
									item.artwork.effect.artworkUid,
								]),
					];
					return ids.every((uid) => resources.has(uid))
						? readTileActorVisualFx({
								item,
								game: {
									getResourceUrlFn,
								},
							})
						: Effect.succeed(undefined);
				});
				yield* runtime.updateFx({
					lighting,
					time,
					items: visuals,
				});
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
				if (controller.signal.aborted)
					console.error("Atmosphere preview cleanup failed.", exit.cause);
				else setFailedFn(true);
			}
		});
		return () => controller.abort();
	}, [
		runtime,
		lighting,
		time,
		items,
		resources,
	]);
	return {
		hostRef,
		failed,
	};
};
