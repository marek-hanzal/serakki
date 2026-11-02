import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useEffect, useState } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createDemoGameFx } from "~/demo-game/fx/createDemoGameFx";
import type { DemoGame } from "~/demo-game/type/DemoGame";
import type { readItemLinePresentationFx } from "~/item-detail/fx/readItemLinePresentationFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { websitePlayground } from "~/site-playground/config/websitePlayground";

export namespace useProductionDemoController {
	export interface Props {
		readonly onStartFn?: () => void;
	}
	export interface Output {
		readonly session?: DemoGame;
		readonly target?: Extract<
			ItemDetailControl.Target,
			{
				kind: "runtime";
			}
		>;
		readonly failed: boolean;
		readonly canSubmitFn: (props: readItemLinePresentationFx.Props) => boolean;
	}
}

/** Owns one demo Worker and watched Detail; teardown closes their exact observation and host scope. */
export const useProductionDemoController = ({
	onStartFn,
}: useProductionDemoController.Props): useProductionDemoController.Output => {
	const [current, setCurrentFn] = useState<{
		readonly session: DemoGame;
		/** Closes new intent before asynchronous session cleanup retires presentation. */
		readonly signal: AbortSignal;
		readonly target: Extract<
			ItemDetailControl.Target,
			{
				kind: "runtime";
			}
		>;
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
					const board = yield* requestGameWorkerFx({
						game: created.game,
						request: {
							op: "board.read",
							payload: {},
						},
					});
					const owner =
						board.value.kind === "ready"
							? board.value.board.actors.find(
									(item) => item.itemUid === binding.itemUid,
								)
							: undefined;
					if (owner === undefined)
						return yield* Effect.fail(
							new Error("Production demo owner is unavailable."),
						);
					const watch = yield* Effect.acquireRelease(
						Effect.sync(() =>
							created.game.observeDetailFn({
								kind: "instance",
								itemId: owner.id,
							}),
						),
						(watch) => Effect.sync(watch.closeFn),
					);
					yield* Effect.tryPromise(() => watch.ready);
					yield* requestGameWorkerFx({
						game: created.game,
						request: {
							op: "session.activate",
							payload: {},
						},
					});
					yield* Effect.tryPromise(() => created.game.setPauseReasonFn("board", false));
					yield* Effect.addFinalizer(() =>
						Effect.promise(() => created.game.setPauseReasonFn("board", true)),
					);
					setCurrentFn({
						session: created,
						signal: controller.signal,
						target: {
							kind: "runtime",
							itemId: owner.id,
							itemUid: owner.itemUid,
							watchId: watch.watchId,
							origin: null,
						},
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
	const target = current?.target;
	const canSubmitFn = useCallback(
		(props: readItemLinePresentationFx.Props) => {
			if (
				current === undefined ||
				current.signal.aborted ||
				props.ownerItemId !== current.target.itemId
			)
				return false;
			const { game } = current.session;
			if (game.presentation.isRetiredFn() || game.getFatalErrorFn() !== null) return false;
			const detail = game.getViewFn().view.detail;
			if (
				detail?.watchId !== current.target.watchId ||
				detail.target.kind !== "live" ||
				detail.target.itemId !== props.ownerItemId ||
				detail.target.itemUid !== binding?.itemUid
			)
				return false;
			if (props.defaultOnly && detail.defaultExecutionUid !== props.executionUid)
				return false;
			if (
				props.jobId !== undefined &&
				detail.detachedJobs.some(
					(job) =>
						job.jobId === props.jobId &&
						job.executionUid === props.executionUid &&
						job.canCancel,
				)
			)
				return true;
			const line = detail.lines.find((line) => line.executionUid === props.executionUid);
			return (
				line !== undefined &&
				line.enabled &&
				(props.jobId === undefined || props.jobId === line.work.jobId)
			);
		},
		[
			current,
			binding?.itemUid,
		],
	);
	useEffect(() => {
		if (binding?.startProductionUid === undefined || current === undefined) return;
		const { game } = current.session;
		let publicationId = game.getViewFn().publicationId;
		return game.subscribeViewFn(() => {
			if (current.signal.aborted) return;
			const frame = game.getViewFn();
			if (frame.publicationId === publicationId) return;
			publicationId = frame.publicationId;
			if (frame.presentation === "reset") return;
			const detail = frame.view.detail;
			if (detail?.watchId !== current.target.watchId) return;
			const executionUid = detail.lines.find(
				(line) => line.productionUid === binding.startProductionUid,
			)?.executionUid;
			// Cosmetic starts survive a zero-duration job; reset/overflow may intentionally omit this history.
			if (
				executionUid !== undefined &&
				frame.view.hints.some(
					(hint) =>
						hint.kind === "production-started" &&
						hint.ownerItemId === current.target.itemId &&
						hint.executionUid === executionUid,
				)
			)
				onStartFn?.();
		});
	}, [
		binding?.startProductionUid,
		current,
		onStartFn,
	]);
	if (cause !== undefined) throw cause;
	return {
		session,
		target,
		failed,
		canSubmitFn,
	};
};
