#!/usr/bin/env node
import { appendFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";

const tool = basename(process.argv[1]);
const args = process.argv.slice(2);
const root = process.env.SERAKKI_INFRA_FIXTURE;

if (tool === "uname") {
	console.log("Darwin");
	process.exit(0);
}
if (tool === "mise" && args.includes("which")) {
	console.log(join(root, "bin/portless"));
	process.exit(0);
}

if (tool === "git") {
	if (
		args.some((arg) =>
			[
				"clone",
				"checkout",
				"fetch",
				"merge-base",
			].includes(arg),
		)
	)
		appendFileSync(join(root, "git-calls.jsonl"), JSON.stringify(args) + "\n");
	if (args.includes("merge-base") && process.env.FAIL_PROVIDER_BRANCH_CONTAINS_PIN === "1")
		process.exit(1);
	if (args[0] === "clone")
		cpSync(args.at(-2), args.at(-1), {
			recursive: true,
		});
	if (args.includes("rev-parse")) console.log("fixture-commit");
	process.exit(0);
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

if (tool === "terraform" && args.includes("apply") && process.env.FAIL_TERRAFORM_APPLY === "1")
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
									S3_ENDPOINT: "https://s3.example.test",
									S3_REGION: "de",
									S3_BUCKET: "fixture-dev-private",
									S3_ACCESS_KEY_ID: "fixture-dev-private",
									S3_SECRET_ACCESS_KEY: "s3-secret",
									NEON_AUTH_BASE_URL: "https://auth.example.test",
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
	if (args.includes("--write-out")) console.log("403");
	else if (url.includes("api.dev") || url.endsWith("/public/health.json"))
		console.log('{"status":"ok"}');
	else console.log("<title>Serakki My Studio Game</title>");
}
