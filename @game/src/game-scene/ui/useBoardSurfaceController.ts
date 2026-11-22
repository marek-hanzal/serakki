import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";
import { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";
import { RegistryContext, useAtom } from "@effect/atom-react";
import { useCallback, useContext, useMemo, type RefObject } from "react";
import { GraphicsSettingsAtom } from "~/settings/atom/GraphicsSettingsAtom";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { TileItemActivationAtom } from "~/tile-interaction/atom/TileItemActivationAtom";
import { Effect } from "effect";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { useBoardRuntime } from "~/game-scene/ui/useBoardRuntime";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { PointerDragThreshold } from "~/primitive/constant/PointerDragThreshold";
import { useGameSceneRuntime } from "~/game-scene/ui/useGameSceneRuntime";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import { writeDiagnosticRecordFx } from "~/diagnostics/fx/writeDiagnosticRecordFx";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { toDiagnosticValueResultFn } from "~/diagnostics/fn/toDiagnosticValueResultFn";

export namespace useBoardSurfaceController {
	export interface Props {
		/** UI policy deciding whether Delete or Backspace during a drag removes the dragged Item; never by default. */
		readonly canRemoveItemsFn?: () => boolean;
		/** Automatic camera movement near canvas edges; enabled unless explicitly disabled. */
		readonly edgePan?: boolean;
		/** Total padding added to each axis of the projected Board when fitting the camera. */
		readonly fitPadding?: number;
		readonly onRuntimeReadyFn?: (runtime: MainRuntime) => () => void;
		readonly reveal?: boolean;
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly pending: boolean;
	}
}

const neverFn = () => false;

/** Binds desktop activation, audio and diagnostics to the existing scene lifetime owner. */
export const useBoardSurfaceController = ({
	canRemoveItemsFn = neverFn,
	edgePan,
	fitPadding,
	onRuntimeReadyFn,
	reveal,
}: useBoardSurfaceController.Props): useBoardSurfaceController.Output => {
	const game = useGameEngine();
	const registry = useContext(RegistryContext);
	const graphics = useMemo(
		() => ({
			readFn: () => registry.get(GraphicsSettingsAtom),
			subscribeFn: (onChangeFn: () => void) =>
				registry.subscribe(GraphicsSettingsAtom, onChangeFn),
		}),
		[
			registry,
		],
	);
	const { playSfxEventFn } = useGameAudioControl();
	const onRejectedDropFn = useCallback(
		() => playSfxEventFn(PresentationSfxEventEnumSchema.enum.ItemDropRejected),
		[
			playSfxEventFn,
		],
	);
	const { openItemDetailFx } = useItemDetailControl();
	const { textures } = useGameSceneRuntime();
	const [pendingOwners, activateItemFn] = useAtom(TileItemActivationAtom(game));
	const activateFn = useCallback(
		(item: TileActorItem, origin: HTMLElement) => {
			activateItemFn({
				item: {
					itemId: item.id,
					itemUid: item.itemUid,
					location: item.location,
				},
				onOpenFx: openItemDetailFx({
					itemId: item.id,
					origin,
				}).pipe(Effect.asVoid),
			});
		},
		[
			activateItemFn,
			openItemDetailFx,
		],
	);

	const createRuntimeFx = useCallback(
		(host: HTMLElement) =>
			createMainRuntimeFx({
				canRemoveItemsFn,
				graphics,
				onCaptureDiagnosticFn: (record) => {
					const frame = toDiagnosticValueResultFn(record.data, 48 * 1024);
					RendererRuntime.runSync(
						writeDiagnosticRecordFx({
							...record,
							data: {
								frame: frame.value,
								frameTruncated: frame.truncated,
							},
						}),
					);
				},
				onMemoryDiagnosticFn: (record) =>
					RendererRuntime.runSync(
						Effect.flatMap(ApplicationDiagnostics, (diagnostics) =>
							diagnostics.writeDiagnosticRecordFx(record, {
								flush: true,
							}),
						),
					),
				dragThreshold: PointerDragThreshold,
				edgePan,
				fitPadding,
				game,
				host,
				onActivateFn: activateFn,
				onRejectedDropFn,
				textures,
				reveal,
			}),
		[
			activateFn,
			canRemoveItemsFn,
			edgePan,
			fitPadding,
			game,
			graphics,
			onRejectedDropFn,
			textures,
			reveal,
		],
	);
	const { hostRef } = useBoardRuntime({
		createRuntimeFx,
		game,
		onRuntimeReadyFn,
	});
	return {
		hostRef,
		pending: pendingOwners.size > 0,
	};
};
