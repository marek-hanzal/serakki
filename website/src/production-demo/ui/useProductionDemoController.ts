import { useEffect, useState } from "react";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createDemoGameFx, type DemoGame } from "../../demo-game/fx/createDemoGameFx";
import { WebsiteRuntime } from "../../website-runtime/service/WebsiteRuntime";
import { production } from "../config/production";
import { cureLineUid, healing } from "../config/healing";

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
	useEffect(() => {
		let active = true;
		let acquired: DemoGame | undefined;
		const failFn = () => {
			if (active) setFailed(true);
		};
		void WebsiteRuntime.runPromise(
			createDemoGameFx({
				config: GameConfigSchema.parse(healingScenario ? healing : production),
				getResourceUrlFn: (uid) => {
					if (!healingScenario) return `/media/production-demo/${uid}.webp`;
					if (uid === "teddy-bear") return "/media/world/teddy-bear.webp";
					return `/media/healing-demo/${uid}.webp`;
				},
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
		healingScenario,
	]);
	const ownerItemId = session?.game
		.getSnapshotFn()
		.items.find((item) => item.item.uid === "workshop")?.id;
	useEffect(() => {
		if (!healingScenario || session === undefined || ownerItemId === undefined) return;
		return session.game.subscribeEventsFn(({ events }) => {
			// A started job confirms the engine consumed the kit; rejected clicks cannot heal the bear.
			if (
				events.some(
					(event) =>
						event.type === "job:started" &&
						event.ownerItemId === ownerItemId &&
						event.lineUid === cureLineUid,
				)
			)
				onCureFn?.();
		});
	}, [
		healingScenario,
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
