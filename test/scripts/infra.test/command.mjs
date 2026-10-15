#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { basename, delimiter, dirname, join } from "node:path";

const tool = basename(process.argv[1]);
const args = process.argv.slice(2);
const root = process.env.SERAKKI_INFRA_FIXTURE;

if (tool === "python3") {
	if (args.length === 1 && args[0] === "-" && process.env.SERAKKI_API_METADATA) {
		console.log('{"id":"fixture-api"}');
		process.exit(0);
	}
	if (args.length === 2 && args[0] === "-" && args[1] === "serakki.dev") {
		console.log(readFileSync(join(root, "resend-domain.json"), "utf8"));
		process.exit(0);
	}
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
	const [operation, file, command] = args;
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
	"AWS_PROFILE",
	"AWS_ENDPOINT_URL",
	"AWS_ACCESS_KEY_ID",
	"BUNNYNET_API_KEY",
	"RESEND_API_KEY",
	"RESEND_BASE_URL",
	"SERAKKI_AUTH_SECRET",
	"STRIPE_SECRET_KEY",
	"STRIPE_PUBLIC_KEY",
	"STRIPE_API_KEY",
	"STRIPE_ACCOUNT",
	...(tool === "vite"
		? [
				"VITE_SERAKKI_API_URL",
				"VITE_SERAKKI_MY_URL",
				"VITE_SERAKKI_GAME_URL",
				"VITE_SERAKKI_STUDIO_URL",
				"SERAKKI_PACK_ORIGIN",
			]
		: []),
	...(tool === "docker" || tool === "portless"
		? [
				"NEON_API_KEY",
				"DATABASE_URL",
				"S3_SECRET_ACCESS_KEY",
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

if (tool === "npm" && process.env.FAIL_NPM_INSTALL === "1") process.exit(17);

if (tool === "terraform" && args.includes("apply") && process.env.FAIL_TERRAFORM_APPLY === "1")
	process.exit(17);

if (tool === "terraform" && args.includes("init") && process.env.FAIL_TERRAFORM_INIT === "1")
	process.exit(17);

if (tool === "terraform" && args.includes("import") && process.env.MAIL_ADOPT_FIXTURE === "1") {
	if (args.at(-1).endsWith("|" + process.env.FAIL_DNS_IMPORT_ID)) process.exit(17);
	const file = join(root, "dns-state-prod.json");
	const state = JSON.parse(readFileSync(file, "utf8"));
	const address = args.at(-2).match(/^bunnynet_dns_record\.([^[]+)(?:\[(.+)\])?$/);
	state.resources.push({
		mode: "managed",
		type: "bunnynet_dns_record",
		name: address[1],
		instances: [
			{
				...(address[2]
					? {
							index_key: JSON.parse(address[2]),
						}
					: {}),
				attributes: {
					zone: 925582,
					id: Number(args.at(-1).split("|").at(-1)),
				},
			},
		],
	});
	writeFileSync(file, JSON.stringify(state));
}

if (tool === "terraform" && args.includes("pull")) {
	console.log(readFileSync(join(root, `dns-state-${process.env.TF_WORKSPACE}.json`), "utf8"));
	process.exit(0);
}
if (tool === "bunny" && args[0] === "dns" && args.includes("list")) {
	console.log(readFileSync(join(root, "dns-live.json"), "utf8"));
	process.exit(0);
}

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
									S3_ENDPOINT: "https://s3.example.test",
									S3_REGION: "de",
									S3_BUCKET: "fixture-dev-private",
									S3_ACCESS_KEY_ID: "fixture-dev-private",
									S3_SECRET_ACCESS_KEY: "s3-secret",
									NEON_AUTH_BASE_URL: "https://auth.example.test",
									SERAKKI_AUTH_SECRET: "fixture-session-secret",
								},
							},
						},
					],
				},
			},
		}),
	);
}

if (tool === "docker") {
	if (args.includes("build") && process.env.FAIL_PREVIEW_BUILD === "1") process.exit(17);
	if (args.includes("port"))
		console.log(args.includes("frontends") ? "127.0.0.1:4567" : "127.0.0.1:4568");
}

if (tool === "portless" && args[0] === "alias" && args[1] === process.env.FAIL_PREVIEW_ALIAS)
	process.exit(17);

if (tool === "portless" && args[0] === "get") console.log("https://serakki.localhost:1355");

if (tool === "terraform" && args.includes("output")) {
	if (args.at(-1) === "api") {
		console.log(
			JSON.stringify({
				custom_url: "https://api.dev.example.test",
			}),
		);
		process.exit(0);
	}
	console.log(
		JSON.stringify(
			Object.fromEntries(
				[
					"site",
					"my",
					"studio",
					"game",
					"pack",
				].map((target, index) => [
					target,
					{
						id: index + 100,
						bucket: `fixture-${process.env.TF_WORKSPACE}-${target}`,
						pullzone: index + 10,
					},
				]),
			),
		),
	);
}

if (tool === "vite") {
	const configIndex = args.indexOf("--config");
	let target =
		configIndex === -1 ? basename(process.cwd()) : basename(dirname(args[configIndex + 1]));
	if (configIndex !== -1 && args[configIndex + 1].endsWith("MigrationViteConfig.ts"))
		target = "migration";
	if (configIndex !== -1 && args[configIndex + 1].endsWith("WebPublisherViteConfig.ts"))
		target = "publisher";
	if (process.env.FAIL_WEB_BUILD === target) process.exit(17);
	const outIndex = args.indexOf("--outDir");
	const output = outIndex === -1 ? join(root, ".out/website/client") : args[outIndex + 1];
	mkdirSync(output, {
		recursive: true,
	});
	if (target === "publisher") {
		writeFileSync(
			join(output, "publish.mjs"),
			`
import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const root = process.env.SERAKKI_INFRA_FIXTURE;
const config = JSON.parse(process.env.SERAKKI_WEB_DEPLOYMENT);
appendFileSync(join(root, "calls.jsonl"), JSON.stringify({
  args: ["publisher", config.environment, ...process.argv.slice(2)],
  env: {
    BUNNYNET_API_KEY: process.env.BUNNYNET_API_KEY,
    NEON_API_KEY: process.env.NEON_API_KEY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    SERAKKI_AUTH_SECRET: process.env.SERAKKI_AUTH_SECRET,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_PUBLIC_KEY: process.env.STRIPE_PUBLIC_KEY,
    STRIPE_API_KEY: process.env.STRIPE_API_KEY,
    STRIPE_ACCOUNT: process.env.STRIPE_ACCOUNT,
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID,
  },
}) + "\\n");
writeFileSync(join(root, "publisher-config.json"), JSON.stringify(config));
if (process.env.FAIL_WEB_PUBLISH === "1") process.exit(17);
`,
		);
	} else if (target === "migration") {
		writeFileSync(
			join(output, "migrate.mjs"),
			process.env.FAIL_LOCAL_MIGRATION === "1" ? "process.exit(17);" : "process.exit(0);",
		);
	} else if (target === "api") {
		writeFileSync(
			join(output, "index.mjs"),
			'export default { fetch: () => new Response(\'{"status":"ok"}\') };',
		);
	} else {
		writeFileSync(join(output, "index.html"), "<html></html>");
		writeFileSync(join(output, "asset.js"), "console.log(1);");
		if (target === "site") {
			mkdirSync(join(root, ".out/website-playground/pack/public/website"), {
				recursive: true,
			});
			writeFileSync(
				join(root, ".out/website-playground/pack/public/website/pack.json"),
				"{}",
			);
		}
	}
}

if (tool === "tsx" && args.includes("web-publication")) {
	const output = args[args.indexOf("--output") + 1];
	const content = "{}";
	const hash = createHash("sha256").update(content).digest("hex");
	mkdirSync(join(output, "pack/public/publication-receipts"), {
		recursive: true,
	});
	writeFileSync(join(output, "publication.json"), content);
	writeFileSync(
		join(output, "pack/public/publication-receipts", `${hash}.json`),
		JSON.stringify({
			hash,
		}),
	);
}

if (tool === "curl") {
	const url = args.at(-1);
	if (url.includes("/releases/download/")) {
		const output = args[args.indexOf("--output") + 1];
		if (process.env.FAIL_PROVIDER_DOWNLOAD === "missing") {
			writeFileSync(output, "partial-download");
			process.exit(22);
		}
		writeFileSync(
			output,
			process.env.FAIL_PROVIDER_DOWNLOAD === "corrupt" ? "corrupt" : "fixture-provider",
		);
		process.exit(0);
	}
	if (args.includes("--write-out")) console.log("403");
	else if (url.endsWith("/health") || url.endsWith("/public/health.json"))
		console.log('{"status":"ok"}');
	else console.log("<title>Serakki My Studio Game</title>");
}
