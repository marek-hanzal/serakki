import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";
import { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";
import { useAtom } from "@effect/atom-react";
import { useCallback, useEffect, useRef } from "react";

import { useTileCommands } from "~/tile-interaction/ui/useTileCommands";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TileDefaultLineCommandAtom } from "~/tile-interaction/atom/TileDefaultLineCommandAtom";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { useBoardRuntime } from "~/game-scene/ui/useBoardRuntime";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";
import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { PointerDragThreshold } from "~/ui/constant/PointerDragThreshold";
import { usePixiGameRuntime } from "~/game-scene/ui/PixiGameRuntime";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import { writeDiagnosticRecordFx } from "~/application-diagnostics/fx/writeDiagnosticRecordFx";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";

/**
 * Mounts the one Pixi-native Board scene into the React-owned game shell.
 *
 * Left click opens Item Detail. Shift+left or middle click admits the effective Default line,
 * while Ctrl+left fills its queue; unavailable actions fall back to Detail. Queue playback
 * owns Autofill and start; the scene owns pointer and display lifecycle.
 */
export const PixiBoardSurface = ({
	onRuntimeReadyFn,
}: {
	readonly onRuntimeReadyFn?: (runtime: MainRuntime) => () => void;
}) => {
	const game = useGameEngine();
	const { playSfxEventFn } = useGameAudioControl();
	const onRejectedDropFn = useCallback(
		() => playSfxEventFn(PresentationSfxEventEnumSchema.enum.ItemDropRejected),
		[
			playSfxEventFn,
		],
	);
	const { runDropFn } = useTileCommands(game);
	const itemDetail = useItemDetailControl();
	const { textures } = usePixiGameRuntime();
	const [enqueueLineState, enqueueLineFn] = useAtom(TileDefaultLineCommandAtom(game));
	const controlsRef = useRef({
		itemDetail,
	});
	controlsRef.current = {
		itemDetail,
	};

	const activateFn = useCallback(
		(item: TileActorItem, intent: MainActivationIntent, origin: HTMLElement) => {
			const { itemDetail: currentItemDetail } = controlsRef.current;
			if (
				intent !== "detail" &&
				item.location.scope === "board" &&
				item.primaryAction.kind === "enqueue-default-line" &&
				item.primaryAction.canEnqueue
			) {
				enqueueLineFn({
					kind: intent === "fill-default-line-queue" ? "fill" : "enqueue",
					ownerItemId: item.id,
				});
				return;
			}
			RendererRuntime.runSync(
				currentItemDetail.openItemDetailFx({
					itemId: item.id,
					origin,
				}),
			);
		},
		[
			enqueueLineFn,
		],
	);

	const createRuntimeFx = useCallback(
		(host: HTMLElement) =>
			createMainRuntimeFx({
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
				dragThreshold: PointerDragThreshold,
				game,
				host,
				onActivateFn: activateFn,
				onDropFn: runDropFn,
				onRejectedDropFn,
				textures,
			}),
		[
			activateFn,
			game,
			runDropFn,
			onRejectedDropFn,
			textures,
		],
	);
	const { hostRef } = useBoardRuntime({
		createRuntimeFx,
		game,
		onRuntimeReadyFn,
	});

	useEffect(() => {
		if (enqueueLineState.kind !== "error") return;
		enqueueLineFn({
			kind: "reset",
		});
	}, [
		enqueueLineFn,
		enqueueLineState,
	]);

	return (
		<div
			ref={hostRef}
			className="size-full min-h-0 min-w-0"
			data-ui="PixiBoardSurface"
			onContextMenu={(event) => event.preventDefault()}
		/>
	);
};
