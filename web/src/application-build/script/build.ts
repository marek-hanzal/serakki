import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createBuilder } from "vite";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const builder = await createBuilder(
	{
		root,
		configFile: fileURLToPath(new URL("../../../vite.config.ts", import.meta.url)),
	},
	null,
);
await builder.buildApp();
const entrypoint = new URL("../../../../.out/web-build/client/index.html", import.meta.url);
if (!(await stat(entrypoint)).isFile()) throw new Error("Missing built website index.");
