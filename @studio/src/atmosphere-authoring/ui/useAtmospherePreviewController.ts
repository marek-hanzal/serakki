// long-file: 268 lines; one preview lifetime: the Materials its frame shows, their resource loads, the canvas runtime and its frame and cursor updates share one mount and failure state.
import type { z } from "zod";
import { Cause, Effect, Exit } from "effect";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { createAtmospherePreviewFx } from "~studio/tile-rendering/fx/createAtmospherePreviewFx";
import { readTileActorVisualFx } from "~studio/tile-presentation/fx/readTileActorVisualFx";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useMaterialResourceUrls } from "~studio/material-authoring/ui/useMaterialResourceUrls";

export namespace useAtmospherePreviewController {
	export interface Props {
		/** Omitted when the caller has nothing to preview, such as an invalid draft. */
		readonly lighting: AtmosphereLightingSchema.Type | undefined;
		readonly time: number;
		/**
		 * The fixed sample's Items. The sample shows only the Atmosphere: its Items lose their own
		 * lamps, emission and glow. A Space instead places its own Board with all of its light.
		 */
		readonly items?: readonly ItemSchema.Type[];
		readonly space?: Pick<z.infer<typeof SpaceSchema>, "width" | "height" | "mask" | "board">;
		readonly zoom?: number;
	}
	export interface Output {
		readonly hostRef: React.RefObject<HTMLDivElement | null>;
		readonly status: "loading" | "ready" | "unavailable";
	}
}

/** A failed live run marks the preview unavailable; a failure surfacing after its abort is only logged. */
const reportExitFn = (
	exit: Exit.Exit<unknown, unknown>,
	signal: AbortSignal,
	setFailedFn: (failed: boolean) => void,
) => {
	if (Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)) return;
	if (signal.aborted) console.error("Atmosphere preview cleanup failed.", exit.cause);
	else setFailedFn(true);
};

/** Supervises the canvas, the Materials it shows and their replaceable resource loads under one mount lifetime. */
export const useAtmospherePreviewController = ({
	lighting,
	time,
	items,
	space,
	zoom,
}: useAtmospherePreviewController.Props): useAtmospherePreviewController.Output => {
	const { config } = useStudioProject();
	const hostRef = useRef<HTMLDivElement>(null);
	const [runtime, setRuntimeFn] = useState<createAtmospherePreviewFx.Runtime>();
	const [failed, setFailedFn] = useState(false);
	const entries = useMemo(
		() =>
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
					}),
		[
			items,
			space,
			config.itemById,
		],
	);
	const backgroundUids = useMemo(
		() => [
			...new Set(
				lighting === undefined
					? []
					: readAtmosphereBackgroundsFn(lighting).flatMap(({ background }) =>
							background?.materialUid === undefined
								? []
								: [
										background.materialUid,
									],
						),
			),
		],
		[
			lighting,
		],
	);
	const materials = useMemo(
		() =>
			[
				...new Set([
					...entries.map(({ item }) => item.artwork.materialUid),
					...backgroundUids,
				]),
			].flatMap((uid) => {
				const material = readArtworkMaterialFn({
					materials: config.materials,
					uid,
				});
				return material === undefined
					? []
					: [
							material,
						];
			}),
		[
			entries,
			backgroundUids,
			config.materials,
		],
	);
	const resources = useMaterialResourceUrls(materials);
	const available = lighting !== undefined;
	useEffect(() => {
		const host = hostRef.current;
		if (host === null || !available) return;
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
		).then((exit) => reportExitFn(exit, controller.signal, setFailedFn));
		return () => {
			controller.abort();
			setRuntimeFn(undefined);
		};
	}, [
		zoom,
		available,
	]);
	useEffect(() => {
		if (runtime === undefined || lighting === undefined || !resources.ready) return;
		const controller = new AbortController();
		const getResourceUrlFn = (uid: number) => {
			const url = resources.urls.get(uid);
			if (url === undefined) throw new Error(`Preview resource ${uid} is not ready.`);
			return url;
		};
		const game = {
			config,
			getResourceUrlFn,
		};
		setFailedFn(false);
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const visuals = yield* Effect.forEach(entries, ({ item, position }) =>
					readTileActorVisualFx({
						item,
						game,
					}).pipe(
						Effect.map((visual) => {
							if (space !== undefined)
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
					backgroundMaterials: yield* Effect.forEach(backgroundUids, (materialUid) =>
						resolveArtworkMaterialFx({
							materialUid,
							...game,
						}),
					),
				});
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => reportExitFn(exit, controller.signal, setFailedFn));
		return () => controller.abort();
	}, [
		runtime,
		lighting,
		entries,
		backgroundUids,
		space,
		config,
		resources,
	]);
	useEffect(() => {
		if (runtime === undefined) return;
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(runtime.setCursorTimeFx(time), {
			signal: controller.signal,
		}).then((exit) => reportExitFn(exit, controller.signal, setFailedFn));
		return () => controller.abort();
	}, [
		runtime,
		time,
	]);
	if (!available || failed)
		return {
			hostRef,
			status: "unavailable",
		};
	return {
		hostRef,
		status: runtime !== undefined && resources.ready ? "ready" : "loading",
	};
};
