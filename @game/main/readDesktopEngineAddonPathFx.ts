import { app } from "electron";
import { Effect } from "effect";
import { join } from "node:path";

export const readDesktopEngineAddonPathFx = Effect.sync(() =>
	app.isPackaged
		? join(process.resourcesPath, "engine", "serakki-engine.node")
		: join(
				app.getAppPath(),
				".out",
				"desktop",
				"engine",
				`${process.platform}_${process.arch}`,
				"serakki-engine.node",
			),
);
