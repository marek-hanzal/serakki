#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { basename, delimiter, join } from "node:path";

const tool = basename(process.argv[1]);
const args = process.argv.slice(2);
const root = process.env.SERAKKI_INFRA_FIXTURE;

if (tool === "python3") {
	const result = spawnSync("python3", args, {
		stdio: "inherit",
		env: {
			...process.env,
			PATH: process.env.PATH.split(delimiter)
				.filter((path) => path !== join(root, "bin"))
				.join(delimiter),
		},
	});
	process.exit(result.status ?? 13);
}

if (tool === "uname") {
	console.log(
		args[0] === "-m"
			? (process.env.PROVIDER_HOST_ARCH ?? "arm64")
			: (process.env.PROVIDER_HOST_OS ?? "Darwin"),
	);
	process.exit(0);
}
if (tool === "mise" && args.includes("which")) {
	console.log(join(root, "bin/portless"));
	process.exit(0);
}

if (tool === "git") {
	appendFileSync(join(root, "git-calls.jsonl"), JSON.stringify(args) + "\n");
	process.exit(19);
}

if (tool === "sops") {
	const [operation, ...options] = args;
	const [file, command] = options.filter((argument) => argument !== "--same-process");
	if (operation !== "exec-env") process.exit(12);
	const result = spawnSync(
		"sh",
		[
			"-c",
			command,
		],
		{
			stdio: "inherit",
			env: {
				...process.env,
				...JSON.parse(readFileSync(file, "utf8")),
			},
		},
	);
	process.exit(result.status ?? 13);
}

const names = [
	"TF_WORKSPACE",
	"TF_LOG",
	"TF_CLI_ARGS_apply",
	"TF_DATA_DIR",
	"TF_VAR_build_environment",
	"AWS_PROFILE",
	"AWS_ENDPOINT_URL",
	"AWS_ACCESS_KEY_ID",
	"BUNNYNET_API_KEY",
	"RESEND_API_KEY",
	"RESEND_BASE_URL",
	"S3SYNC_ACCESS_KEY",
	"S3SYNC_SECRET_KEY",
	"SERAKKI_AUTH_SECRET",
	"SERAKKI_PREMIUM_KEY",
	"SERAKKI_CATALOG_STORAGE",
	"SERAKKI_USER_DATA_KEY",
	"SERAKKI_USER_DATA_STORAGE",
	"SERAKKI_USER_DATA_ORIGIN",
	"SERAKKI_DEFAULT_GAME",
	"STRIPE_SECRET_KEY",
	"STRIPE_PUBLIC_KEY",
	"STRIPE_API_KEY",
	"STRIPE_ACCOUNT",
	...([
		"vite",
		"srvx",
		"portless",
	].includes(tool)
		? [
				"AWS_SECRET_ACCESS_KEY",
				"NEON_API_KEY",
				"DATABASE_URL",
				"S3_SECRET_ACCESS_KEY",
			]
		: []),
	...(tool === "vite" || (tool === "tsx" && args[0] === "src/application-build/script/build.ts")
		? [
				"SERAKKI_APP_ORIGIN",
				"SERAKKI_ASSET_ORIGIN",
				"SERAKKI_HOST",
				"VITE_SERAKKI_CATALOG_URLS",
				"SERAKKI_PUBLIC_ORIGIN",
				"SERAKKI_PREMIUM_ORIGIN",
				"SERAKKI_COMMUNITY_ORIGIN",
			]
		: []),
	...(tool === "srvx" || tool === "portless"
		? [
				"APP_ENV",
				"SERAKKI_HOST",
				"SERAKKI_APP_ORIGIN",
				"SERAKKI_PUBLIC_ORIGIN",
				"PORT",
			]
		: []),
];
const env = Object.fromEntries(
	names
		.filter((name) => process.env[name] !== undefined)
		.map((name) => [
			name,
			process.env[name],
		]),
);
appendFileSync(
	join(root, "calls.jsonl"),
	JSON.stringify({
		args:
			tool === "terraform"
				? args
				: [
						tool,
						...args,
					],
		env,
	}) + "\n",
);

if (
	tool === "terraform" &&
	process.env.SERAKKI_INFRA_REAL_TERRAFORM &&
	(args.includes("init") || args.some((arg) => arg.startsWith("-fs-mirror=")))
) {
	const result = spawnSync(process.env.SERAKKI_INFRA_REAL_TERRAFORM, args, {
		stdio: "inherit",
	});
	process.exit(result.status ?? 13);
}

if (tool === "npm" && process.env.FAIL_NPM_INSTALL === "1") process.exit(17);

if (tool === "terraform" && args.includes("apply") && process.env.FAIL_TERRAFORM_APPLY === "1")
	process.exit(17);

if (tool === "terraform" && args.includes("apply") && process.env.APPLY_ARGC_APPEND)
	appendFileSync(join(root, "Argcfile.sh"), process.env.APPLY_ARGC_APPEND);

if (tool === "terraform" && args.includes("init") && process.env.FAIL_TERRAFORM_INIT === "1")
	process.exit(17);

if (tool === "terraform" && args.includes("show")) {
	console.log(
		JSON.stringify({
			values: {
				outputs: {
					environment: {
						value: {
							name: "dev",
						},
					},
				},
				root_module: {
					resources: [
						{
							address: "neon_project.app",
							values: {
								connection_uri:
									"postgresql://fixture:database-secret@dev.example.test/app",
							},
						},
						{
							address: "neon_function.api",
							values: {
								environment_variables: {
									SERAKKI_USER_DATA_ORIGIN: "https://user.dev.example.test",
									SERAKKI_USER_DATA_KEY: "fixture-user-data-key",
									SERAKKI_USER_DATA_STORAGE:
										process.env.MISSING_PREVIEW_STORAGE === "1"
											? undefined
											: JSON.stringify({
													endpoint: "https://de-s3.storage.bunnycdn.com",
													region: "de",
													bucket: "fixture-dev-user",
													accessKeyId: "fixture-dev-user",
													secretAccessKey: "fixture-user-data-secret",
												}),
									SERAKKI_DEFAULT_GAME: JSON.stringify({
										source: "https://premium.dev.example.test",
										projectId: "serakki",
									}),
									NEON_AUTH_BASE_URL: "https://auth.example.test",
									SERAKKI_AUTH_SECRET: "fixture-session-secret",
									SERAKKI_PREMIUM_KEY: "fixture-premium-key",
									SERAKKI_CATALOG_STORAGE: JSON.stringify(
										[
											"public",
											"premium",
											"community",
										].map((channel) => ({
											url: `https://${channel}.dev.example.test`,
											endpoint: "https://de-s3.storage.bunnycdn.com",
											region: "de",
											bucket: `fixture-dev-${channel}`,
											key: `fixture-${channel}-readonly-key`,
										})),
									),
									SERAKKI_PUBLIC_ORIGIN: "https://public.dev.example.test",
									SERAKKI_PREMIUM_ORIGIN: "https://premium.dev.example.test",
									SERAKKI_COMMUNITY_ORIGIN: "https://community.dev.example.test",
								},
							},
						},
					],
				},
			},
		}),
	);
}

if (tool === "portless" && args[0] === "--name") {
	if (process.env.FAIL_PREVIEW_START === "1") process.exit(17);
	const command = args.slice(args.indexOf("--") + 1);
	const result = spawnSync(command[0], command.slice(1), {
		stdio: "inherit",
		env: {
			...process.env,
			PORT: "4567",
		},
	});
	process.exit(result.status ?? 13);
}

if (tool === "srvx" && process.env.FAIL_PREVIEW_SERVER === "1") process.exit(17);

if (tool === "portless" && args[0] === "get")
	console.log(
		process.env.FAIL_PREVIEW_ORIGIN === "1"
			? "http://serakki.localhost:1355"
			: "https://serakki.localhost:1355",
	);

if (
	tool === "vite" ||
	(tool === "tsx" && args[0] === "src/application-build/script/build.ts" && args[1] === "start")
) {
	const configIndex = args.indexOf("--config");
	const target =
		configIndex !== -1 && args[configIndex + 1].endsWith("MigrationViteConfig.ts")
			? "migration"
			: "app";
	if (process.env.FAIL_WEB_BUILD === target) process.exit(17);
	const outIndex = args.indexOf("--outDir");
	let output = join(
		root,
		".out/web-build",
		process.env.SERAKKI_WEB_ENVIRONMENT ?? "local",
		"client",
	);
	if (outIndex !== -1) output = args[outIndex + 1];
	mkdirSync(output, {
		recursive: true,
	});
	if (target === "migration") {
		writeFileSync(
			join(output, "migrate.mjs"),
			`import { appendFileSync } from "node:fs";
const names = ${JSON.stringify(names)};
appendFileSync(process.env.SERAKKI_INFRA_FIXTURE + "/calls.jsonl", JSON.stringify({
  args: ["migration"],
  env: Object.fromEntries(names.filter(name => process.env[name] !== undefined).map(name => [name, process.env[name]]))
}) + "\\n");
process.exit(${process.env.FAIL_LOCAL_MIGRATION === "1" ? 17 : 0});`,
		);
	} else {
		writeFileSync(join(output, "index.html"), "<html></html>");
		writeFileSync(join(output, "_shell.html"), "<html>shell</html>");
		writeFileSync(join(output, "asset.js"), "console.log(1);");
		const server = join(
			root,
			".out/web-build",
			process.env.SERAKKI_WEB_ENVIRONMENT ?? "local",
			"server",
		);
		mkdirSync(server, {
			recursive: true,
		});
		writeFileSync(
			join(server, "index.mjs"),
			`export default { fetch: () => new Response('{"status":"ok"}') };`,
		);
	}
}

if (tool === "curl") {
	const url = args.at(-1);
	if (url.includes("/releases/download/")) {
		const output = args[args.indexOf("--output") + 1];
		if (process.env.FAIL_PROVIDER_DOWNLOAD === "missing") {
			writeFileSync(output, "partial-download");
			process.exit(22);
		}
		const body = url.endsWith(".zip")
			? readFileSync(join(root, "script-provider.zip"))
			: "fixture-provider";
		writeFileSync(output, process.env.FAIL_PROVIDER_DOWNLOAD === "corrupt" ? "corrupt" : body);
		process.exit(0);
	}
}

if (tool === "tsx" && args.includes("src/site-build/main.ts")) {
	mkdirSync(join(root, ".out/website-playground/pack/website"), {
		recursive: true,
	});
	writeFileSync(join(root, ".out/website-playground/pack/website/pack.json"), "{}");
}

if (
	tool === "tsx" &&
	args[0] === "src/application-build/script/build.ts" &&
	args[1] === "desktop"
) {
	mkdirSync(join(root, ".out/desktop/build/main"), {
		recursive: true,
	});
	writeFileSync(join(root, ".out/desktop/build/main/index.js"), "");
}
