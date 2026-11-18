import { fileURLToPath } from "node:url";
import { markdownHtmlPlugin } from "./src/application-build/plugin/markdownHtmlPlugin.ts";
import { configDefaults, defineConfig } from "vitest/config";
import { wikiPlugin } from "./src/application-build/plugin/wikiPlugin.ts";

const platformTests = [
	"test/application-settings/fx/createFilesystemPreferencesFx.test.ts",
	"test/filesystem-write/FilesystemWrite.test.ts",
	"test/filesystem-write/FilesystemWriteCause.test.ts",
	"test/game-persistence/fx/createFilesystemGameSaveFilesFx.test.ts",
	"test/game-persistence/fx/createFilesystemGameSaveFilesFx.cause.test.ts",
	"test/project-authoring/filesystem/ProjectFiles.test.ts",
	"test/project-authoring/filesystem/Deletion.test.ts",
	"test/electron/game-catalog/createFilesystemGameDirectoryCatalogFx.test.ts",
	"test/electron/CliInstallation.test.ts",
	"test/electron/CliRemovalClaim.test.ts",
	"test/game-config-source/fx/collectSourceFilesFx.test.ts",
	"test/game-directory/fx/hashGameDirectoryFx.lifecycle.test.ts",
	"test/game-build/fx/buildGameDirectoryFx.lifecycle.test.ts",
	"test/resource-authoring/fx/withStudioResourceUploadsFx.test.ts",
	"test/game-config-resource/fx/prepareVisualResourceFileFx.lifecycle.test.ts",
];
const engineDesktopTests = [
	"test/engine-worker/fx/createEngineWorkerExecutionFx.test.ts",
	"test/engine-worker/fx/loadNativeGameEngineFx.test.ts",
];

export default defineConfig({
	plugins: [
		markdownHtmlPlugin,
		wikiPlugin,
	],
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("./src", import.meta.url)),
			"~electron": fileURLToPath(new URL("./electron", import.meta.url)),
			"~shared": fileURLToPath(new URL("./shared", import.meta.url)),
			"~test": fileURLToPath(new URL("./test", import.meta.url)),
		},
	},
	test: {
		projects:
			process.env.SERAKKI_ENGINE_DESKTOP_TEST === "1"
				? [
						{
							extends: true,
							test: {
								name: "engine-desktop",
								include: engineDesktopTests,
							},
						},
					]
				: [
						{
							extends: true,
							test: {
								name: "unit",
								include: [
									"test/**/*.test.{ts,tsx}",
								],
								exclude: [
									...configDefaults.exclude,
									...platformTests,
									...engineDesktopTests,
								],
							},
						},
						{
							extends: true,
							test: {
								name: "platform",
								include: platformTests,
							},
						},
					],
		clearMocks: true,
		environment: "node",
		fileParallelism: true,
		isolate: true,
		maxWorkers: "100%",
		pool: "threads",
		restoreMocks: true,
		setupFiles: [
			"./test/setup.ts",
		],
		testTimeout: 10_000,
		unstubEnvs: true,
		unstubGlobals: true,
		watch: false,
	},
});
