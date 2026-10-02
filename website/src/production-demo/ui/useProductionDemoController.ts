import { useEffect, useState } from "react";
import { createDemoGameFx, type DemoGame } from "../../demo-game/fx/createDemoGameFx";
import { WebsiteRuntime } from "../../website-runtime/service/WebsiteRuntime";
import {
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "../../playground/config/websitePlayground";
import { readPlaygroundConfigFn } from "../../playground/fn/readPlaygroundConfigFn";

export namespace useProductionDemoController {
	export interface Props {
		readonly healing?: boolean;
		readonly onCureFn?: () => void;
	}
	export interface Output {
		readonly session?: DemoGame;
		readonly ownerItemId?: string;
		readonly failed: boolean;
	}
}

/** Holds one in-memory production session; navigation and restock dispose its command scope. */
export const useProductionDemoController = ({
	healing: healingScenario = false,
	onCureFn,
}: useProductionDemoController.Props): useProductionDemoController.Output => {
	const [session, setSession] = useState<DemoGame>();
	const [failed, setFailed] = useState(false);
	const binding = healingScenario ? websitePlayground.lines.home : websitePlayground.lines.game;
	useEffect(() => {
		if (binding === undefined) return;
		let active = true;
		let acquired: DemoGame | undefined;
		const failFn = () => {
			if (active) setFailed(true);
		};
		void WebsiteRuntime.runPromise(
			createDemoGameFx({
				config: readPlaygroundConfigFn(websitePlayground.config, binding.boardUid),
				resources: websitePlayground.resources,
				getResourceUrlFn: readWebsiteResourceUrlFn,
				onFailureFn: failFn,
			}),
		)
			.then((created) => {
				if (!active) return WebsiteRuntime.runPromise(created.closeFx);
				acquired = created;
				setSession(created);
			})
			.catch(failFn);
		return () => {
			active = false;
			if (acquired !== undefined)
				void WebsiteRuntime.runPromise(acquired.closeFx).catch((cause) =>
					console.error("Production demo failed to close.", cause),
				);
		};
	}, [
		binding?.boardUid,
	]);
	const ownerItemId = session?.game
		.getSnapshotFn()
		.items.find((item) => item.item.uid === binding?.itemUid)?.id;
	useEffect(() => {
		if (
			binding?.onStartLineUid === undefined ||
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
						event.lineUid === binding?.onStartLineUid,
				)
			)
				onCureFn?.();
		});
	}, [
		binding?.onStartLineUid,
		session,
		ownerItemId,
		onCureFn,
	]);
	return {
		session,
		ownerItemId,
		failed,
	};
};
