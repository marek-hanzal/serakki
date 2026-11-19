import type { z } from "zod";
import { Cause, Effect, Exit } from "effect";
import { useEffect, useRef, useState } from "react";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createAtmospherePreviewFx } from "~/tile-rendering/fx/createAtmospherePreviewFx";
import { readTileActorVisualFx } from "~studio/tile-presentation/fx/readTileActorVisualFx";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";

export namespace useAtmospherePreviewController {
	export interface Props {
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly time: number;
		readonly items?: readonly ItemSchema.Type[];
		readonly space?: Pick<z.infer<typeof SpaceSchema>, "width" | "height" | "mask" | "board">;
		readonly config: GameConfig;
		readonly resources: ReadonlyMap<number, MediaUrl>;
		readonly zoom?: number;
		readonly atmosphereOnly?: boolean;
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
	space,
	config,
	resources,
	zoom,
	atmosphereOnly = false,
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
							zoom,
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
	}, [
		zoom,
	]);
	useEffect(() => {
		if (runtime === undefined) return;
		const controller = new AbortController();
		const getResourceUrlFn = (uid: number) => {
			const url = resources.get(uid);
			if (url === undefined) throw new Error(`Preview resource ${uid} is not ready.`);
			return url;
		};
		setFailedFn(false);
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const entries =
					space === undefined
						? (items ?? []).map((item) => ({
								item,
								position: undefined,
							}))
						: space.board.flatMap(({ itemUid, x, y }) => {
								const item = config.itemById.get(itemUid);
								return item === undefined
									? []
									: [
											{
												item,
												position: {
													x,
													y,
												},
											},
										];
							});
				const visuals = yield* Effect.forEach(entries, ({ item, position }) =>
					readTileActorVisualFx({
						item,
						game: {
							config,
							getResourceUrlFn,
						},
					}).pipe(
						Effect.map((visual) => {
							if (!atmosphereOnly)
								return {
									...visual,
									position,
								};
							// Keep the sample's surface and shadows under the authored Atmosphere.
							return {
								...visual,
								position,
								lighting:
									visual.lighting === undefined
										? undefined
										: {
												...visual.lighting,
												source: undefined,
											},
								material: {
									...visual.material,
									definition: {
										...visual.material.definition,
										emissive: undefined,
										glow: undefined,
									},
									emissive: undefined,
									glow: undefined,
									bloom: undefined,
									glowBloom: undefined,
								},
							};
						}),
					),
				);
				yield* runtime.updateFx({
					lighting,
					time: "cursor",
					items: visuals,
					space,
					backgroundMaterials: yield* Effect.forEach(
						[
							...new Set(
								readAtmosphereBackgroundsFn(lighting).flatMap(({ background }) =>
									background?.materialUid === undefined
										? []
										: [
												background.materialUid,
											],
								),
							),
						],
						(materialUid) =>
							resolveArtworkMaterialFx({
								materialUid,
								config,
								getResourceUrlFn,
							}),
					),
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
		items,
		space,
		config,
		resources,
		atmosphereOnly,
	]);
	useEffect(() => {
		if (runtime === undefined) return;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(runtime.setCursorTimeFx(time), {
			signal: controller.signal,
		}).then((exit) => {
			if (
				!controller.signal.aborted &&
				Exit.isFailure(exit) &&
				!Cause.hasInterruptsOnly(exit.cause)
			)
				setFailedFn(true);
		});
		return () => controller.abort();
	}, [
		runtime,
		time,
	]);
	return {
		hostRef,
		failed,
	};
};
