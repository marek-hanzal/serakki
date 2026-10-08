import { readWebsiteLineBindingFn } from "../../playground/fn/readWebsiteLineBindingFn";
import { Cause, Effect, Exit } from "effect";
import { useEffect, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createDemoGameFx, type DemoGame } from "../../demo-game/fx/createDemoGameFx";
import {
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "../../playground/config/websitePlayground";
import { readPlaygroundConfigFn } from "../../playground/fn/readPlaygroundConfigFn";

export namespace useProductionDemoController {
	export interface Props {
		readonly onStartFn?: () => void;
	}
	export interface Output {
		readonly session?: DemoGame;
		readonly ownerItemId?: string;
		readonly failed: boolean;
	}
}

/** Holds one in-memory production session; unmount disposes its command scope. */
export const useProductionDemoController = ({
	onStartFn,
}: useProductionDemoController.Props): useProductionDemoController.Output => {
	const [session, setSession] = useState<DemoGame>();
	const [failed, setFailed] = useState(false);
	const binding = readWebsiteLineBindingFn(websitePlayground.config);
	useEffect(() => {
		if (binding === undefined) return;
		const controller = new AbortController();
		const failFn = () => {
			if (!controller.signal.aborted) setFailed(true);
		};
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const created = yield* Effect.acquireRelease(
						createDemoGameFx({
							config: readPlaygroundConfigFn(
								websitePlayground.config,
								binding.boardUid,
							),
							resources: websitePlayground.resources,
							getResourceUrlFn: readWebsiteResourceUrlFn,
							onFailureFn: failFn,
						}),
						(session) => session.closeFx,
						{
							interruptible: true,
						},
					);
					setSession(created);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
				if (controller.signal.aborted)
					console.error("Production demo failed to close.", exit.cause);
				else failFn();
			}
		});
		return () => controller.abort();
	}, [
		binding?.boardUid,
	]);
	const ownerItemId = session?.game
		.getSnapshotFn()
		.items.find((item) => item.item.uid === binding?.itemUid)?.id;
	useEffect(() => {
		if (
			binding?.startLineUid === undefined ||
			session === undefined ||
			ownerItemId === undefined
		)
			return;
		return session.game.subscribeEventsFn(({ events }) => {
			// A started job confirms the engine consumed the kit; rejected clicks cannot change the animal pose.
			if (
				events.some(
					(event) =>
						event.type === "job:started" &&
						event.ownerItemId === ownerItemId &&
						event.lineUid === binding?.startLineUid,
				)
			)
				onStartFn?.();
		});
	}, [
		binding?.startLineUid,
		session,
		ownerItemId,
		onStartFn,
	]);
	return {
		session,
		ownerItemId,
		failed,
	};
};
