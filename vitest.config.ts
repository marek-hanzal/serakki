import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { markdownHtmlPlugin } from "./src/application-build/plugin/markdownHtmlPlugin.ts";
import { configDefaults, defineConfig } from "vitest/config";
import { viteYamlPluginFn } from "./src/application-build/plugin/viteYamlPluginFn.ts";
import { registrationArtworkPlugin } from "./src/application-build/plugin/registrationArtworkPlugin.ts";
import { compileAccountMailTemplatesFx } from "./src/authentication-mail-build/fx/compileAccountMailTemplatesFx.ts";

const accountMailTemplates = await Effect.runPromise(compileAccountMailTemplatesFx());

const platformTests = [
	"test/application-settings/fx/createFilesystemPreferencesFx.test.ts",
	"test/filesystem-write/FilesystemWrite.test.ts",
	"test/game-persistence/fx/createFilesystemGameSaveFilesFx.test.ts",
	"test/project-authoring/filesystem/ProjectFiles.test.ts",
	"test/project-authoring/filesystem/Deletion.test.ts",
	"test/electron/editor-project/createEditorJsonExportDirectoryFx.test.ts",
	"test/electron/game-catalog/createFilesystemGameDirectoryCatalogFx.test.ts",
	"test/electron/CliInstallation.test.ts",
	"test/electron/CliRemovalClaim.test.ts",
	"test/application-build/fx/stageBundledGamesFx.test.ts",
	"test/game-config-source/fx/collectSourceFilesFx.test.ts",
	"test/game-config-resource/fx/transcodeAudioResourceFileFx.test.ts",
	"test/resource-authoring/fx/withEditorResourceUploadsFx.test.ts",
	"test/game-config-resource/fx/prepareGameArtworkFx.test.ts",
	"test/game-config-resource/fx/prepareVisualResourceFileFx.lifecycle.test.ts",
	"test/scripts/desktopArchive.test.ts",
];

export default defineConfig({
	define: {
		__SERAKKI_MAIL_TEMPLATES__: JSON.stringify(accountMailTemplates),
	},
	plugins: [
		markdownHtmlPlugin,
		viteYamlPluginFn(),
		registrationArtworkPlugin,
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
						"test/authentication/http/AuthProtocolDispatch.test.ts",
						"test/authentication-mail/http/AuthMailDispatch.test.ts",
						"test/application-backend/server/CloudRequestMethod.test.ts",
						"test/user-data/http/UserDataFileRedirect.test.ts",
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
			{
				extends: true,
				resolve: {
					alias: {
						"#tanstack-router-entry": fileURLToPath(
							new URL("./src/router.tsx", import.meta.url),
						),
						"#tanstack-start-entry": fileURLToPath(
							new URL("./src/start.ts", import.meta.url),
						),
					},
				},
				test: {
					name: "auth-dispatch",
					include: [
						"test/authentication/http/AuthProtocolDispatch.test.ts",
						"test/authentication-mail/http/AuthMailDispatch.test.ts",
						"test/application-backend/server/CloudRequestMethod.test.ts",
						"test/user-data/http/UserDataFileRedirect.test.ts",
					],
					// These protocol regressions need Start's native dispatcher and build entries.
					server: {
						deps: {
							inline: [
								/@tanstack\/(?:react-start(?:-server)?|start-server-core)\//,
							],
						},
					},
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
