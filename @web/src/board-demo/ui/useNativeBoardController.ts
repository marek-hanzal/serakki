import { Cause, Effect, Exit } from "effect";
import { useEffect, useRef, useState, type RefObject } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createDemoBoardFx } from "~web/board-demo/fx/createDemoBoardFx";
import type { DemoGame } from "~web/demo-game/type/DemoGame";
import type { websiteBoardSlots as WebsiteBoardSlot } from "~web/site-playground/constant/websiteBoardSlots";

export namespace useNativeBoardController {
	export interface Props {
		readonly demo: WebsiteBoardSlot;
		readonly clockPreview?: boolean;
	}
	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly session?: DemoGame;
	}
}

/** Owns one demo Scope and stops camera wheel events before they reach the document. */
export function useNativeBoardController({
	demo,
	clockPreview = false,
}: useNativeBoardController.Props): useNativeBoardController.Output {
	const hostRef = useRef<HTMLDivElement>(null);
	const [session, setSessionFn] = useState<DemoGame>();
	const [failure, setFailureFn] = useState<unknown>();
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const stopCameraWheelFn = (event: WheelEvent) => {
			if (
				event.target instanceof Element &&
				event.target.closest('[data-ui="BoardSurface"]') !== null
			)
				event.stopPropagation();
		};
		host.addEventListener("wheel", stopCameraWheelFn, {
			capture: true,
			passive: true,
		});
		return () =>
			host.removeEventListener("wheel", stopCameraWheelFn, {
				capture: true,
			});
	}, [
		session,
	]);
	useEffect(() => {
		const controller = new AbortController();
		const failFn = (cause?: unknown) => {
			if (!controller.signal.aborted) {
				console.error("Demo Board failed.", cause);
				setFailureFn(cause ?? new Error("Demo Board failed."));
			}
		};
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const created = yield* Effect.acquireRelease(
						createDemoBoardFx({
							demo,
							clockPreview,
							onFailureFn: failFn,
						}),
						(board) => board.closeFx,
						{
							interruptible: true,
						},
					);
					setSessionFn(created);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit)) {
				if (controller.signal.aborted) {
					if (!Cause.hasInterruptsOnly(exit.cause))
						console.error("Demo Board failed to close.", exit.cause);
				} else failFn(exit.cause);
			}
		});
		return () => controller.abort();
	}, [
		demo,
		clockPreview,
	]);
	if (failure !== undefined) throw failure;
	return {
		hostRef,
		session,
	};
}
