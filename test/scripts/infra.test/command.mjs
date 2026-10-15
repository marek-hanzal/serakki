#!/usr/bin/env node
import { appendFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";

const tool = basename(process.argv[1]);
const args = process.argv.slice(2);
const root = process.env.SERAKKI_INFRA_FIXTURE;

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
	if (process.env.FAIL_WEB_BUILD === target) process.exit(17);
	const outIndex = args.indexOf("--outDir");
	const output = outIndex === -1 ? join(root, ".out/website/client") : args[outIndex + 1];
	mkdirSync(output, {
		recursive: true,
	});
	if (target === "migration") {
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
		if (process.env.MULTI_WEB_UPLOAD === "1") {
			for (let index = 2; index <= 4; index++)
				writeFileSync(join(output, `asset${index}.js`), "console.log(1);");
		}
	}
}

if (tool === "tsx" && args.includes("web-publication")) {
	const output = args[args.indexOf("--output") + 1];
	const content = "{}";
	const hash = createHash("sha256").update(content).digest("hex");
	mkdirSync(join(output, "content/publication-receipts"), {
		recursive: true,
	});
	writeFileSync(join(output, "publication.json"), content);
	writeFileSync(
		join(output, "content/publication-receipts", `${hash}.json`),
		JSON.stringify({
			hash,
		}),
	);
}

if (tool === "curl") {
	const url = args.at(-1);
	if (url.endsWith("/publication/activate")) {
		if (process.env.FAIL_WEB_ACTIVATION === "1") process.exit(22);
		console.log(args[args.indexOf("-d") + 1]);
	} else if (url.includes("api.dev")) console.log('{"status":"ok"}');
	else console.log("<title>Serakki My Studio Game</title>");
}

if (tool === "bunny" && args.slice(0, 3).join(" ") === "storage files upload") {
	if (process.env.FAIL_WEB_UPLOAD === basename(args[3])) process.exit(17);
	if (process.env.MULTI_WEB_UPLOAD === "1") {
		await new Promise((resolveFn) => setTimeout(resolveFn, 200));
		appendFileSync(join(root, "settled-uploads.txt"), basename(args[3]) + "\n");
	}
}
