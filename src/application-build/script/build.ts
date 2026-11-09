import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Effect } from "effect";
import { z } from "zod";
import { SerakkiBuildSchema } from "../schema/SerakkiBuildSchema";

// Argc and Terraform pass distribution mode as an argument. Vite's own mode
// continues to select development/production behavior independently.
Effect.gen(function* () {
	const [target, mode] = yield* Effect.try(() =>
		z
			.tuple([
				z.enum([
					"start",
					"desktop",
					"dev",
				]),
				SerakkiBuildSchema.shape.mode,
			])
			.parse(process.argv.slice(2)),
	);
	const config = {
		define: {
			__SERAKKI_BUILD__: JSON.stringify({
				mode,
			} satisfies SerakkiBuildSchema.Type),
		},
	};
	yield* Effect.tryPromise(async () => {
		if (target === "start") {
			const { createBuilder } = await import("vite");
			const builder = await createBuilder(config, null);
			await builder.buildApp();
			const client = builder.environments.client;
			if (client === undefined) throw new Error("Missing Vite client build environment.");
			const entrypoint =
				process.env.SERAKKI_BUILD_TARGET === "site" ? "index.html" : "_shell.html";
			const shell = resolve(client.config.root, client.config.build.outDir, entrypoint);
			if (!(await stat(shell)).isFile())
				throw new Error(`Expected a regular application entrypoint: ${shell}`);
			return;
		}
		const { build, createServer } = await import("electron-vite");
		if (target === "desktop") await build(config);
		else await createServer(config, {});
	});
}).pipe(NodeRuntime.runMain);
