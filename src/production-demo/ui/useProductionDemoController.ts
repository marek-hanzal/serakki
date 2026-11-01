import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useEffect, useState } from "react";
import { isMatching } from "ts-pattern";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createDemoGameFx } from "~/demo-game/fx/createDemoGameFx";
import type { DemoGame } from "~/demo-game/type/DemoGame";
import { readItemLinePresentationFx } from "~/item-detail/fx/readItemLinePresentationFx";
import { websitePlayground } from "~/site-playground/config/websitePlayground";

export namespace useProductionDemoController {
	export interface Props {
		readonly onStartFn?: () => void;
	}
	export interface Output {
		readonly session?: DemoGame;
		readonly ownerItemId?: string;
		readonly failed: boolean;
		readonly canSubmitFn: (props: readItemLinePresentationFx.Props) => boolean;
	}
}

/** Holds one in-memory production session; unmount disposes its command scope. */
export const useProductionDemoController = ({
	onStartFn,
}: useProductionDemoController.Props): useProductionDemoController.Output => {
	const [current, setCurrentFn] = useState<{
		readonly session: DemoGame;
		/** Closes new intent before asynchronous session cleanup retires presentation. */
		readonly signal: AbortSignal;
	}>();
	const session = current?.session;
	const [failed, setFailedFn] = useState(false);
	const [cause, setCauseFn] = useState<Cause.Cause<unknown>>();
	const binding = websitePlayground.production;
	useEffect(() => {
		if (binding === undefined) return;
		const controller = new AbortController();
		const failFn = () => {
			if (!controller.signal.aborted) setFailedFn(true);
		};
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const created = yield* Effect.acquireRelease(
						createDemoGameFx({
							spaceUid: binding.boardUid,
							onFailureFn: failFn,
						}),
						(session) => session.closeFx,
						{
							interruptible: true,
						},
					);
					setCurrentFn({
						session: created,
						signal: controller.signal,
					});
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isSuccess(exit)) return;
			if (controller.signal.aborted) {
				if (!Cause.hasInterruptsOnly(exit.cause))
					console.error("Production demo failed to close.", exit.cause);
				return;
			}
			if (Option.isSome(readExactCauseFailureFn(exit.cause))) failFn();
			else {
				console.error("Production demo failed.", exit.cause);
				setCauseFn(exit.cause);
			}
		});
		return () => controller.abort();
	}, [
		binding?.boardUid,
	]);
	const ownerItemId = session?.game
		.getSnapshotFn()
		.items.find((item) => item.item.uid === binding?.itemUid)?.id;
	const canSubmitFn = useCallback(
		(props: readItemLinePresentationFx.Props) => {
			const requestedOwnerItemId = props.ownerItemId;
			if (
				current === undefined ||
				current.signal.aborted ||
				requestedOwnerItemId !== ownerItemId
			)
				return false;
			const { game } = current.session;
			if (game.presentation.isRetiredFn() || game.getFatalErrorFn() !== null) return false;
			const runtime = game.getSnapshotFn();
			const owner = runtime.items.find((item) => item.id === requestedOwnerItemId);
			if (
				owner?.item.uid !== binding?.itemUid ||
				owner?.location.scope !== "board" ||
				owner.location.space !== runtime.currentSpace
			)
				return false;
			const presentation = game.readFn(readItemLinePresentationFx(props));
			if (Exit.isFailure(presentation)) throw presentation.cause;
			return presentation.value;
		},
		[
			current,
			ownerItemId,
			binding?.itemUid,
		],
	);
	useEffect(() => {
		if (
			binding?.startProductionUid === undefined ||
			session === undefined ||
			ownerItemId === undefined
		)
			return;
		const executionUid = readItemLineUseUidFn({
			type: "production",
			uid: binding.startProductionUid,
		});
		return session.game.subscribeEventsFn(({ events }) => {
			// A started job confirms the engine consumed the kit; rejected clicks cannot change the animal pose.
			if (
				events.some(
					isMatching({
						type: "job:started",
						ownerItemId,
						executionUid,
					}),
				)
			)
				onStartFn?.();
		});
	}, [
		binding?.startProductionUid,
		session,
		ownerItemId,
		onStartFn,
	]);
	if (cause !== undefined) throw cause;
	return {
		session,
		ownerItemId,
		failed,
		canSubmitFn,
	};
};
