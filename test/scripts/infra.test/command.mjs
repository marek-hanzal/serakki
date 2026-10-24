import {
	appendFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

// Stable PATH launchers invoke Node explicitly; mutable state stays in this test's root.
const tool = process.argv[2];
const args = process.argv.slice(3);
const root = process.env.SERAKKI_INFRA_FIXTURE;

if (tool === "argc" && args[0] === "--argc-eval") {
	const result = spawnSync(readFileSync(join(root, "real-argc"), "utf8"), args, {
		stdio: [
			"inherit",
			"pipe",
			"inherit",
		],
		encoding: "utf8",
	});
	// Infrastructure scenarios isolate setup and publication from platform packaging.
	process.stdout.write(
		"build_steam_overlay_surface() { mkdir -p .out/desktop/steam/osx; printf fixture > .out/desktop/steam/osx/libserakki_overlay.dylib; }\n",
	);
	process.stdout.write(
		"build_release_artifacts() { argc build-desktop --mode game --project game/serakki --project game/serakki-mini || return $?; argc build-desktop --mode mini --project game/serakki-mini; }\n",
	);
	process.stdout.write(result.stdout ?? "");
	process.exit(result.status ?? 1);
}

if (tool === "docker") process.exit(args[0] === "info" ? 0 : 1);

if (tool === "mise" && args.includes("which")) {
	console.log(fileURLToPath(new URL("./bin/portless", import.meta.url)));
	process.exit(0);
}

if (tool === "git") {
	appendFileSync(join(root, "git-calls.jsonl"), JSON.stringify(args) + "\n");
	process.exit(19);
}

const readSecretsFn = (file) => {
	const value = JSON.parse(readFileSync(file, "utf8"));
	return value.fixtureEncrypted ? value.data : value;
};
const publicKeyFn = (identity) =>
	`age1${identity.replace("AGE-SECRET-KEY-", "").replaceAll("-", "").toLowerCase()}`;

if (tool === "age-keygen") {
	if (args[0] === "-y") console.log(publicKeyFn(readFileSync(args[1], "utf8").trim()));
	else {
		const destination = args[args.indexOf("-o") + 1];
		const workspace = basename(destination).split(".")[1];
		writeFileSync(
			destination,
			workspace === "dev"
				? "AGE-SECRET-KEY-FIXTURE\n"
				: `AGE-SECRET-KEY-${workspace.toUpperCase()}-FIXTURE\n`,
		);
	}
	process.exit(0);
}

if (tool === "sops") {
	const index = args.findIndex((argument) =>
		[
			"encrypt",
			"decrypt",
			"exec-env",
			"edit",
		].includes(argument),
	);
	const operation = args[index];
	const options = args.slice(index + 1);
	const [file, command] = options.filter((argument) => argument !== "--same-process");
	let source = file;
	if (operation === "decrypt") source = options.at(-1);
	else if (operation === "encrypt") source = options[options.indexOf("--filename-override") + 1];
	appendFileSync(
		join(root, "sops-calls.jsonl"),
		JSON.stringify({
			operation,
			file: source,
			age: options.includes("--age") ? options[options.indexOf("--age") + 1] : undefined,
			config: args.includes("--config") ? args[args.indexOf("--config") + 1] : undefined,
			key_file: process.env.SOPS_AGE_KEY_FILE,
		}) + "\n",
	);
	if (operation === "encrypt") {
		const data = readFileSync(0, "utf8");
		if (process.env.FAIL_SOPS_ENCRYPT === "1") process.exit(18);
		console.log(
			JSON.stringify({
				fixtureEncrypted: randomUUID(),
				age: options.includes("--age") ? options[options.indexOf("--age") + 1] : undefined,
				data: JSON.parse(data),
			}),
		);
		process.exit(0);
	}
	if (operation === "decrypt") {
		const source = options.at(-1);
		if (
			process.env.FAIL_SOPS_DECRYPT === "1" ||
			(process.env.FAIL_SOPS_CHECK === "1" && source.includes(".enc."))
		)
			process.exit(18);
		if (process.env.REQUIRE_RESTORED_IDENTITY === "1") {
			const identity =
				process.env.SOPS_AGE_KEY ??
				(process.env.SOPS_AGE_KEY_FILE !== "/dev/null" &&
				existsSync(process.env.SOPS_AGE_KEY_FILE ?? "")
					? readFileSync(process.env.SOPS_AGE_KEY_FILE, "utf8").trim()
					: "");
			const stored = JSON.parse(readFileSync(source, "utf8"));
			const recipient =
				stored.age ?? (source.includes(".prod.") ? "age1prodfixture" : "age1fixture");
			if (publicKeyFn(identity) !== recipient) process.exit(18);
		}
		console.log(JSON.stringify(readSecretsFn(source)));
		process.exit(0);
	}
	if (operation === "edit") process.exit(0);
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
				...readSecretsFn(file),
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
	"TF_VAR_publish_binaries",
	"TF_VAR_prepared",
	"TF_VAR_state_zone_id",
	"TF_VAR_stripe",
	"TF_VAR_stripe_public",
	"TF_VAR_github",
	"AWS_PROFILE",
	"AWS_ENDPOINT_URL",
	"AWS_ACCESS_KEY_ID",
	"AWS_REQUEST_CHECKSUM_CALCULATION",
	"BUNNYNET_API_KEY",
	"NEON_API_KEY",
	"RESEND_API_KEY",
	"RESEND_BASE_URL",
	"S3SYNC_ACCESS_KEY",
	"S3SYNC_SECRET_KEY",
	"SERAKKI_AUTH_SECRET",
	"SERAKKI_AUTH_MAIL_KEY",
	"SERAKKI_PREMIUM_KEY",
	"SERAKKI_CATALOG_STORAGE",
	"SERAKKI_CATALOG_PUBLICATION_STORAGE",
	"SERAKKI_USER_DATA_KEY",
	"SERAKKI_USER_DATA_STORAGE",
	"SERAKKI_USER_DATA_ORIGIN",
	"STRIPE_SECRET_KEY",
	"STRIPE_PUBLIC_KEY",
	"STRIPE_API_KEY",
	"SERAKKI_STRIPE_OFFERS",
	"SERAKKI_CHECKOUT_POLICY",
	"STRIPE_ACCOUNT",
	...([
		"vite",
		"srvx",
		"portless",
		"tsx",
	].includes(tool)
		? [
				"AWS_SECRET_ACCESS_KEY",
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

if (tool === "argc" && args[0] === "build-desktop" && process.env.FAIL_RELEASE_BUILD === "1")
	process.exit(42);

if (tool === "terraform" && args.includes("apply") && process.env.FAIL_TERRAFORM_APPLY === "1")
	process.exit(17);

if (tool === "terraform" && args.includes("apply")) {
	let stage = "app";
	if (args.includes("-chdir=infra/bootstrap")) stage = "bootstrap";
	else if (args.some((argument) => argument.startsWith("-target="))) stage = "resend";
	if (process.env.FAIL_TERRAFORM_STAGE === stage) process.exit(17);
}

if (tool === "terraform" && args.includes("apply") && process.env.APPLY_ARGC_APPEND)
	appendFileSync(join(root, "Argcfile.sh"), process.env.APPLY_ARGC_APPEND);

if (tool === "terraform" && args.includes("init")) {
	const directory = args.find((argument) => argument.startsWith("-chdir="))?.slice(7);
	const key = `${directory.split("/").at(-1)}/terraform.tfstate`;
	mkdirSync(join(root, directory, ".terraform"), {
		recursive: true,
	});
	writeFileSync(
		join(root, directory, ".terraform/terraform.tfstate"),
		JSON.stringify({
			backend: {
				type: "s3",
				config: {
					bucket: "fixture-state",
					key,
					region: "de",
					endpoints: {
						s3: "https://de-s3.storage.bunnycdn.com",
					},
					workspace_key_prefix: key.startsWith("app/") ? "workspaces" : undefined,
				},
			},
		}),
	);
	if (directory === "infra/app" && existsSync(join(root, ".out/terraform/mirror")))
		cpSync(join(root, ".out/terraform/mirror"), join(root, directory, ".terraform/providers"), {
			recursive: true,
		});
}

if (tool === "terraform" && args.includes("show")) {
	if (process.env.FAIL_TERRAFORM_SHOW === "1") process.exit(17);
	if (existsSync(join(root, ".catalog-refresh-state.json"))) {
		console.log(readFileSync(join(root, ".catalog-refresh-state.json"), "utf8"));
		process.exit(0);
	}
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
									STRIPE_API_KEY: "fixture-runtime-stripe-key",
									STRIPE_PUBLIC_KEY: "pk_test_fixture",
									SERAKKI_STRIPE_OFFERS: "fixture-checkout-offers",
									SERAKKI_CHECKOUT_POLICY: "fixture-checkout-policy",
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
									SERAKKI_AUTH_MAIL_KEY: "synthetic-mail-key",
									SERAKKI_AUTH_MAIL_SENDER: "auth@example.test",
									SERAKKI_AUTH_MAIL_NAME: "Serakki Test",
									SERAKKI_AUTH_ORIGINS: "[]",
									SERAKKI_AUTH_SECRET: "fixture-session-secret",
									SERAKKI_PREMIUM_KEY: "fixture-premium-key",
									SERAKKI_CATALOG_PUBLICATION_STORAGE:
										"fixture-catalog-write-bindings",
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

if (tool === "tsx" && args[0] === "src/pack-catalog/script/refresh.ts") {
	writeFileSync(join(root, ".catalog-refresh-input.json"), readFileSync(0, "utf8"));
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

if (tool === "portless" && args[0] === "get")
	console.log(
		process.env.FAIL_PREVIEW_ORIGIN === "1"
			? "http://serakki.localhost:1355"
			: "https://serakki.localhost:1355",
	);

if (
	(tool === "vite" && args[0] === "build") ||
	(tool === "tsx" && args[0] === "src/application-build/script/build.ts" && args[1] === "start")
) {
	if (process.env.FAIL_WEB_BUILD) process.exit(17);
	if (process.env.SERAKKI_HOST === "local") {
		mkdirSync(join(root, ".output/public/licenses"), {
			recursive: true,
		});
		writeFileSync(
			join(root, ".output/public/licenses/THIRD-PARTY-NOTICES.txt"),
			"compiled dependency notices",
		);
	}
	const output = join(root, ".out/web-build");
	mkdirSync(join(output, "client"), {
		recursive: true,
	});
	mkdirSync(join(output, "server"), {
		recursive: true,
	});
	writeFileSync(join(output, "client/index.html"), "<html></html>");
	writeFileSync(join(output, "client/_shell.html"), "<html>shell</html>");
	writeFileSync(join(output, "client/asset.js"), "console.log(1);");
	writeFileSync(
		join(output, "server/index.mjs"),
		`export default { fetch: () => new Response('{"status":"ok"}') };`,
	);
}

if (tool === "curl") {
	const url = args.includes("--url") ? args[args.indexOf("--url") + 1] : args.at(-1);
	if (args.includes("--config") && args[args.indexOf("--config") + 1] === "-") {
		const config = readFileSync(0, "utf8");
		if (process.env.FAIL_AUTH_NETWORK === "1") process.exit(7);
		process.stdout.write(
			config.includes("fixture-revoked") ? "401" : (process.env.AUTH_STATUS ?? "200"),
		);
		process.exit(0);
	}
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

if (tool === "bunny" && args.slice(0, 2).join(" ") === "storage zones") {
	const zone = join(root, ".state-zone.json");
	if (args[2] === "list") {
		let zones = existsSync(zone) ? readFileSync(zone, "utf8") : "[]";
		if (process.env.BUNNYNET_API_KEY === "fixture-bunny-wrong-account") zones = "[]";
		if (process.env.BUNNYNET_API_KEY === "fixture-bunny-other-zone")
			zones = JSON.stringify([
				{
					Name: "fixture-state",
					Id: 8,
				},
			]);
		console.log(zones);
	}
	if (args[2] === "create")
		writeFileSync(
			zone,
			JSON.stringify([
				{
					Name: args[3],
					Id: 7,
				},
			]),
		);
	if (args[2] === "credentials")
		console.log(
			JSON.stringify({
				accessKeyId: "fixture-state",
				region: "de",
				secretAccessKey: "fixture-state-secret",
			}),
		);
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
