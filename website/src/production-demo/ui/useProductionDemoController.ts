import { useEffect, useState } from "react";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createDemoGameFx, type DemoGame } from "../../demo-game/fx/createDemoGameFx";
import { WebsiteRuntime } from "../../website-runtime/service/WebsiteRuntime";
import { production } from "../config/production";

export namespace useProductionDemoController {
	export interface Output {
		readonly session?: DemoGame;
		readonly ownerItemId?: string;
		readonly failed: boolean;
	}
}

/** Holds one in-memory production session; navigation and restock dispose its command scope. */
export const useProductionDemoController = (): useProductionDemoController.Output => {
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
				config: GameConfigSchema.parse(production),
				getResourceUrlFn: (uid) => `/media/production-demo/${uid}.webp`,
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
	}, []);
	const ownerItemId = session?.game
		.getSnapshotFn()
		.items.find((item) => item.item.uid === "workshop")?.id;
	return {
		session,
		ownerItemId,
		failed,
	};
};
