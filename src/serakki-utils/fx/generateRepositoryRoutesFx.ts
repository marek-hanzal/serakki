import { createEditorRouteTreeGeneratorFn } from "~/application-build/plugin/createEditorRouteTreeGeneratorFn";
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
				const root = resolve(repository);
				const config = getConfig(
					{
						target: "react",
						routesDirectory: "./src/@routes",
						generatedRouteTree: "./src/_route.ts",
						tmpDir: resolve(root, ".out/cache/tanstack"),
						autoCodeSplitting: false,
						quoteStyle: "double",
						plugins: [
							createEditorRouteTreeGeneratorFn(
								resolve(root, "src/editor-entry/ui/_route.ts"),
							),
						],
					},
					root,
				);
				await new Generator({
					config,
					root,
				}).run();
			},
			catch: (cause) =>
				new Error("Failed to generate the repository route tree.", {
					cause,
				}),
		}),
);
