import { configDefaults, defineConfig } from "vitest/config";
import { sourceAliases } from "./vite.aliases.ts";

const platformTests = [
	"test/application-settings/fx/createFilesystemPreferencesFx.test.ts",
	"test/filesystem-write/FilesystemWrite.test.ts",
	"test/filesystem-write/FilesystemWriteCause.test.ts",
	"test/game-persistence/fx/createFilesystemGameSaveFilesFx.test.ts",
	"test/game-persistence/fx/createFilesystemGameSaveFilesFx.cause.test.ts",
	"test/electron/game-catalog/createFilesystemGameDirectoryCatalogFx.test.ts",
	"test/game-directory/fx/hashGameDirectoryFx.lifecycle.test.ts",
];
const engineDesktopTests = [
	"test/engine-worker/fx/createEngineWorkerExecutionFx.test.ts",
	"test/engine-worker/fx/loadNativeGameEngineFx.test.ts",
];

export default defineConfig({
	resolve: {
		alias: sourceAliases,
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
