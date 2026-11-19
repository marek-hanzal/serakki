import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";
import { sourceAliases } from "./vite.aliases.ts";

const platformTests = [
	"test/project-authoring/filesystem/ProjectFiles.test.ts",
	"test/project-authoring/filesystem/Deletion.test.ts",
	"test/electron/CliInstallation.test.ts",
	"test/electron/CliRemovalClaim.test.ts",
	"test/game-config-source/fx/collectSourceFilesFx.test.ts",
	"test/game-build/fx/buildGameDirectoryFx.lifecycle.test.ts",
	"test/resource-authoring/fx/withStudioResourceUploadsFx.test.ts",
	"test/game-config-resource/fx/prepareVisualResourceFileFx.lifecycle.test.ts",
];
export default defineConfig({
	server: {
		fs: {
			allow: [
				fileURLToPath(new URL("..", import.meta.url)),
			],
		},
	},
	resolve: {
		alias: [
			...[
				"react/jsx-dev-runtime",
				"react/jsx-runtime",
				"react-dom/client",
				"react",
				"react-dom",
				"@effect/atom-react",
				"@tanstack/react-router",
				"@tanstack/react-start",
				"@tanstack/react-start/client",
				"@tanstack/react-start/server",
				"lucide-react",
				"motion/react",
				"@floating-ui/react",
				"three",
			].map((name) => ({
				find: new RegExp(`^${name}$`),
				replacement: fileURLToPath(import.meta.resolve(name)),
			})),
			...Object.entries(sourceAliases).map(([find, replacement]) => ({
				find,
				replacement,
			})),
		],
		dedupe: [
			"react",
			"react-dom",
			"effect",
			"@effect/atom-react",
			"@tanstack/react-router",
			"vitest",
		],
	},
	test: {
		projects: [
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
