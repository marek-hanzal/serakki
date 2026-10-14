#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, join } from "node:path";

const tool = basename(process.argv[1]);
const args = process.argv.slice(2);
const root = process.env.SERAKKI_INFRA_FIXTURE;

if (tool === "git") {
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

if (tool === "terraform" && args.includes("output")) {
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
	const target = basename(process.cwd());
	if (process.env.FAIL_WEB_BUILD === target) process.exit(17);
	const outIndex = args.indexOf("--outDir");
	const output = outIndex === -1 ? join(root, ".out/website/client") : args[outIndex + 1];
	mkdirSync(output, {
		recursive: true,
	});
	if (target === "api") {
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

if (tool === "curl") {
	const url = args.at(-1);
	if (url.includes("api.dev")) console.log('{"status":"ok"}');
	else
		console.log(
			"<title>Serakki</title>Hello from Serakki My Studio Game\nHello from Serakki Studio\nHello from Serakki Game",
		);
}

if (tool === "bunny" && args.slice(0, 3).join(" ") === "storage files upload") {
	if (process.env.FAIL_WEB_UPLOAD === basename(args[3])) process.exit(17);
	if (process.env.MULTI_WEB_UPLOAD === "1") {
		await new Promise((resolveFn) => setTimeout(resolveFn, 200));
		appendFileSync(join(root, "settled-uploads.txt"), basename(args[3]) + "\n");
	}
}
