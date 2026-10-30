import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";
import { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";
import { RegistryContext, useAtom } from "@effect/atom-react";
import { useCallback, useContext, useMemo, type RefObject } from "react";
import { GraphicsSettingsAtom } from "~/application-settings/atom/GraphicsSettingsAtom";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TileDefaultLineCommandAtom } from "~/tile-interaction/atom/TileDefaultLineCommandAtom";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { useBoardRuntime } from "~/game-scene/ui/useBoardRuntime";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";
import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { PointerDragThreshold } from "~/ui/constant/PointerDragThreshold";
import { usePixiGameRuntime } from "~/game-scene/ui/usePixiGameRuntime";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import { writeDiagnosticRecordFx } from "~/application-diagnostics/fx/writeDiagnosticRecordFx";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";

export namespace usePixiBoardSurfaceController {
	export interface Props {
		/** Automatic camera movement near canvas edges; enabled unless explicitly disabled. */
		readonly edgePan?: boolean;
		readonly onRuntimeReadyFn?: (runtime: MainRuntime) => () => void;
		readonly reveal?: boolean;
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly pending: boolean;
	}
}

/** Binds desktop activation, audio and diagnostics to the existing scene lifetime owner. */
export const usePixiBoardSurfaceController = ({
	edgePan,
	onRuntimeReadyFn,
	reveal,
}: usePixiBoardSurfaceController.Props): usePixiBoardSurfaceController.Output => {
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
	const { textures } = usePixiGameRuntime();
	const [pendingOwners, enqueueLineFn] = useAtom(TileDefaultLineCommandAtom(game));
	const activateFn = useCallback(
		(item: TileActorItem, intent: MainActivationIntent, origin: HTMLElement) => {
			const direct = item.ui === "direct";
			if (
				(direct || intent !== "detail") &&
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
			if (direct) return;
			RendererRuntime.runSync(
				openItemDetailFx({
					itemId: item.id,
					origin,
				}),
			);
		},
		[
			enqueueLineFn,
			openItemDetailFx,
		],
	);

	const createRuntimeFx = useCallback(
		(host: HTMLElement) =>
			createMainRuntimeFx({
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
				dragThreshold: PointerDragThreshold,
				edgePan,
				game,
				host,
				onActivateFn: activateFn,
				onRejectedDropFn,
				textures,
				reveal,
			}),
		[
			activateFn,
			edgePan,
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
