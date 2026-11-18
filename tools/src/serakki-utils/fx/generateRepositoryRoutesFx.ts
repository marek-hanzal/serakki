import { Generator, getConfig } from "@tanstack/router-generator";
import { Effect } from "effect";
import { resolve } from "node:path";

export namespace generateRepositoryRoutesFx {
	export interface Props {
		readonly repository: string;
	}
}

export const generateRepositoryRoutesFx = Effect.fn("generateRepositoryRoutesFx")(
	({ repository }: generateRepositoryRoutesFx.Props) =>
		Effect.tryPromise({
			try: async () => {
				for (const name of [
					"@game",
					"@web",
				]) {
					const root = resolve(repository, name);
					const config = getConfig(
						{
							target: "react",
							routesDirectory: "./src/@routes",
							generatedRouteTree: "./src/_route.ts",
							tmpDir: resolve(root, ".out/cache/tanstack"),
							autoCodeSplitting: false,
							quoteStyle: "double",
						},
						root,
					);
					await new Generator({
						config,
						root,
					}).run();
				}
			},
			catch: (cause) =>
				new Error("Failed to generate the module route trees.", {
					cause,
				}),
		}),
);
