import { execFile } from "node:child_process";
import {
	copyFile,
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	realpath,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { WebDeploymentSchema } from "~/web-deployment/schema/WebDeploymentSchema";
import { backend, prepareDeployFn, prepareFixtureFn } from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
let root: string;
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
const runFn = (command: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) => {
	const child = execFileFn(
		process.platform === "darwin" ? "/bin/bash" : "bash",
		[
			"Argcfile.sh",
			command,
			...args,
		],
		{
			cwd: root,
			env: {
				...process.env,
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_INFRA_FIXTURE: root,
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
	child.child.stdin?.end();
	return child;
};
const callsFn = async () =>
	(await readFile(join(root, "calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => CallSchema.parse(JSON.parse(line)));

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-infra-"));
	await prepareFixtureFn(root);
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("Bunny infrastructure command admission", () => {
	it("installs project dependencies and pinned providers without credentials or a backend", async () => {
		await rm(join(root, "infra/secrets.enc.json"));
		await rm(join(root, "infra/app/.terraform/terraform.tfstate"));
		await rm(join(root, ".out/terraform"), {
			recursive: true,
		});
		await runFn("install");
		const calls = await callsFn();
		expect(calls[0]?.args).toEqual([
			"npm",
			"ci",
		]);
		expect(calls.filter((call) => call.args[0] === "curl")).toHaveLength(4);
		expect(calls.every((call) => call.args[0] === "npm" || call.args[0] === "curl")).toBe(true);
		expect(
			await readFile(
				join(
					root,
					".out/terraform/mirror/registry.terraform.io/marek-hanzal/script/1.0.0/darwin_arm64/terraform-provider-script_v1.0.0",
				),
				"utf8",
			),
		).toBe("fixture-provider");
	});

	it("stops project installation before provider downloads when JavaScript installation fails", async () => {
		await expect(
			runFn("install", [], {
				FAIL_NPM_INSTALL: "1",
			}),
		).rejects.toThrow();
		expect((await callsFn()).map((call) => call.args)).toEqual([
			[
				"npm",
				"ci",
			],
		]);
	});

	it("fails project installation when a provider release download fails", async () => {
		await expect(
			runFn("install", [], {
				FAIL_PROVIDER_DOWNLOAD: "missing",
			}),
		).rejects.toThrow();
		expect((await callsFn()).map((call) => call.args[0])).toEqual([
			"npm",
			"curl",
		]);
	});

	it("keeps JavaScript setup available on hosts without provider releases", async () => {
		const result = await runFn("install", [], {
			PROVIDER_HOST_OS: "MINGW64_NT-10.0",
			PROVIDER_HOST_ARCH: "x86_64",
		});
		expect(result.stdout).toContain("Terraform provider releases support");
		expect((await callsFn()).map((call) => call.args)).toEqual([
			[
				"npm",
				"ci",
			],
		]);
	});

	it.each([
		"dev",
		"prod",
	])("checks every %s HTTPS target using only that environment's DNS", async (environment) => {
		await prepareDeployFn(root);
		await runFn("web-smoke", [
			environment,
		]);
		const requests = (await callsFn()).filter((call) => call.args[0] === "curl");
		const suffix = environment === "dev" ? ".dev.example.test" : ".example.test";
		expect(requests.map((call) => call.args.at(-1))).toEqual([
			environment === "dev" ? "https://dev.example.test/" : "https://example.test/",
			`https://api${suffix}/health`,
			`https://public${suffix}/catalog.json`,
			`https://public${suffix}/health.json`,
			`https://community${suffix}/catalog.json`,
			`https://community${suffix}/health.json`,
			`https://premium${suffix}/catalog.json`,
			`https://premium${suffix}/health.json`,
		]);
	});
	it("fails hosted smoke when a CDN catalog declares a different channel", async () => {
		await prepareDeployFn(root);
		await expect(
			runFn(
				"web-smoke",
				[
					"dev",
				],
				{
					FAIL_CHANNEL_CATALOG: "premium",
				},
			),
		).rejects.toThrow();
	});
	it("pins the requested workspace and removes inherited debug/auto-approve/credential overrides", async () => {
		await runFn(
			"infra-apply",
			[
				"prod",
			],
			{
				TF_WORKSPACE: "dev",
				TF_LOG: "TRACE",
				TF_CLI_ARGS_apply: "-auto-approve",
				TF_DATA_DIR: "/wrong/backend",
				AWS_PROFILE: "wrong-account",
				AWS_ENDPOINT_URL: "https://wrong.example",
				AWS_ACCESS_KEY_ID: "wrong-key",
				BUNNYNET_API_KEY: "wrong-provider",
				RESEND_API_KEY: "wrong-resend-account",
				RESEND_BASE_URL: "https://wrong-resend-endpoint.example",
				STRIPE_API_KEY: "inherited-stripe-key",
				STRIPE_ACCOUNT: "acct_inherited",
			},
		);
		const calls = await callsFn();
		expect(calls[0]?.args).toContain("web-deployment");
		expect(calls[0]?.env).toEqual({});
		expect(calls.filter((call) => call.args[0] === "-chdir=infra/app")).toEqual([
			{
				args: [
					"-chdir=infra/app",
					"workspace",
					"select",
					"prod",
				],
				env: {
					AWS_ACCESS_KEY_ID: "fixture-state",
					BUNNYNET_API_KEY: "fixture-provider-key",
					RESEND_API_KEY: "fixture-resend-key",
					STRIPE_API_KEY: "fixture-stripe-secret",
				},
			},
			{
				args: [
					"-chdir=infra/app",
					"apply",
				],
				env: {
					TF_WORKSPACE: "prod",
					AWS_ACCESS_KEY_ID: "fixture-state",
					BUNNYNET_API_KEY: "fixture-provider-key",
					RESEND_API_KEY: "fixture-resend-key",
					STRIPE_API_KEY: "fixture-stripe-secret",
				},
			},
		]);
	});

	it("maps the supplied Stripe key for dev plans without printing it or requiring a key prefix", async () => {
		const result = await runFn(
			"infra-plan",
			[
				"dev",
			],
			{
				STRIPE_SECRET_KEY: "inherited-secret",
				STRIPE_PUBLIC_KEY: "inherited-public",
				STRIPE_API_KEY: "inherited-provider-key",
				STRIPE_ACCOUNT: "acct_inherited",
			},
		);
		const calls = await callsFn();
		expect(calls.some((call) => call.args.includes("plan"))).toBe(true);
		expect(calls[0]?.args).toContain("web-deployment");
		expect(calls[0]?.env).toEqual({});
		for (const call of calls.filter((call) => call.args[0] === "-chdir=infra/app")) {
			expect(call.env.STRIPE_API_KEY).toBe("fixture-stripe-secret");
			expect(call.env.STRIPE_SECRET_KEY).toBeUndefined();
			expect(call.env.STRIPE_PUBLIC_KEY).toBeUndefined();
			expect(call.env.STRIPE_ACCOUNT).toBeUndefined();
			expect(call.args.join(" ")).not.toContain("fixture-stripe-secret");
		}
		expect(result.stdout + result.stderr).not.toContain("fixture-stripe-secret");
	});

	it("initializes the requested workspace and mail identity together without publishing DNS", async () => {
		await runFn(
			"infra-init",
			[
				"dev",
			],
			{
				TF_WORKSPACE: "prod",
				TF_CLI_ARGS_apply: "-auto-approve",
			},
		);
		const calls = await callsFn();
		expect(calls.map((call) => call.args)).toEqual([
			[
				"-chdir=infra/app",
				"init",
				"-backend-config=.backend.s3.tfbackend",
			],
			[
				"-chdir=infra/app",
				"workspace",
				"select",
				"-or-create",
				"dev",
			],
			[
				"-chdir=infra/app",
				"apply",
				"-target=resend_domain.mail",
				"-target=resend_api_key.auth",
			],
		]);
		expect(calls[0]?.env.TF_WORKSPACE).toBe("default");
		expect(calls[2]?.env).toMatchObject({
			TF_WORKSPACE: "dev",
			RESEND_API_KEY: "fixture-resend-key",
		});
		expect(calls.every((call) => call.env.TF_CLI_ARGS_apply === undefined)).toBe(true);
	});

	it("does not register mail after a failed Terraform initialization", async () => {
		await expect(
			runFn(
				"infra-init",
				[
					"prod",
				],
				{
					FAIL_TERRAFORM_INIT: "1",
				},
			),
		).rejects.toMatchObject({
			code: 17,
		});
		expect((await callsFn()).some((call) => call.args.includes("apply"))).toBe(false);
	});

	it("imports the exact DNS identity without applying or losing quoted instance keys", async () => {
		const address = 'bunnynet_dns_record.mail["Receiving:MX:example.test"]';
		await runFn("infra-dns-import", [
			"prod",
			address,
			"123",
		]);
		const calls = await callsFn();
		expect(calls.at(-1)?.args).toEqual([
			"-chdir=infra/app",
			"import",
			address,
			"925582|123",
		]);
		expect(calls.at(-1)?.env.TF_WORKSPACE).toBe("prod");
		expect(calls.some((call) => call.args.includes("apply"))).toBe(false);
	});

	it("audits native Pull Zone DNS and rejects unmanaged records or type drift while preserving Google verification", async () => {
		const record = {
			Id: 123,
			Name: "",
			Type: 7,
			LinkName: "200",
			Value: "fixture-site",
			Ttl: 300,
			Priority: 0,
		};
		const google = {
			Id: 124,
			Name: "",
			Type: 3,
			Value: "google-site-verification=fixture",
			Ttl: 3600,
			Priority: 0,
		};
		await writeFile(
			join(root, "dns-state-dev.json"),
			JSON.stringify({
				resources: [],
			}),
		);
		await writeFile(
			join(root, "dns-state-prod.json"),
			JSON.stringify({
				resources: [
					{
						mode: "managed",
						type: "bunnynet_dns_record",
						name: "public",
						instances: [
							{
								index_key: "site",
								attributes: {
									id: 123,
									zone: 925582,
									name: "",
									type: "PullZone",
									pullzone_id: 200,
									value: record.Value,
									ttl: 300,
									priority: 0,
								},
							},
						],
					},
				],
			}),
		);
		await writeFile(
			join(root, "dns-live.json"),
			JSON.stringify([
				record,
				google,
				{
					...record,
					Id: 125,
					Name: "old",
					Value: "unmanaged.example.test",
				},
			]),
		);
		await expect(runFn("infra-dns-audit")).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining('"unmanaged"'),
		});
		await writeFile(
			join(root, "dns-live.json"),
			JSON.stringify([
				{
					...record,
					Type: 3,
				},
				google,
			]),
		);
		await expect(runFn("infra-dns-audit")).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining('"drift"'),
		});
		await writeFile(
			join(root, "dns-live.json"),
			JSON.stringify([
				{
					...record,
					LinkName: "201",
				},
				google,
			]),
		);
		await expect(runFn("infra-dns-audit")).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining('"drift"'),
		});
		await writeFile(
			join(root, "dns-live.json"),
			JSON.stringify([
				record,
				google,
			]),
		);
		const result = await runFn("infra-dns-audit");
		expect(JSON.parse(result.stdout)).toMatchObject({
			managed: 1,
			google_verification: [
				{
					id: "124",
				},
			],
			unmanaged: [],
			drift: [],
		});
		expect(result.stdout).not.toContain("fixture-resend-key");
	});

	it("refuses zone-wide DNS inspection when environments point to different zones", async () => {
		const file = join(root, "infra/app.json");
		const config = JSON.parse(await readFile(file, "utf8"));
		config.prod.dns_zone_id = 123;
		await writeFile(file, JSON.stringify(config));
		await expect(runFn("infra-dns-info")).rejects.toThrow(
			"Application environments must share one DNS zone",
		);
		expect(await callsFn()).toEqual([]);
	});

	it("rejects a backend with the right bucket/key but another S3 endpoint before Terraform runs", async () => {
		await writeFile(
			join(root, "infra/app/.terraform/terraform.tfstate"),
			JSON.stringify({
				backend: {
					...backend,
					config: {
						...backend.config,
						endpoints: {
							s3: "https://wrong.example",
						},
					},
				},
			}),
		);
		await expect(
			runFn("infra-plan", [
				"dev",
			]),
		).rejects.toThrow("Backend missing or mismatched");
		expect(await callsFn()).toEqual([]);
	});

	it("rejects an unsupported workspace and keeps mutating-command help read-only", async () => {
		await expect(
			runFn("infra-apply", [
				"default",
			]),
		).rejects.toThrow("<dev|prod>");
		await runFn("infra-bootstrap-create", [
			"--help",
		]);
		await runFn("infra-apply", [
			"--help",
		]);
		expect(await callsFn()).toEqual([]);
	});

	it("refuses to overwrite encrypted credentials before prompting or importing", async () => {
		const existing = await readFile(join(root, "infra/secrets.enc.json"), "utf8");
		await expect(runFn("infra-secrets-init")).rejects.toThrow("Secrets already exist");
		expect(await readFile(join(root, "infra/secrets.enc.json"), "utf8")).toBe(existing);
		expect(await callsFn()).toEqual([]);
	});

	it("refuses the coordinated deploy before cloud access when a hosted configuration is missing", async () => {
		await expect(
			runFn("deploy", [
				"dev",
			]),
		).rejects.toThrow("Web deployment is not ready");
		expect(await callsFn()).toEqual([]);
	});

	it("refuses cloud publication when the pinned provider binary was modified", async () => {
		await prepareDeployFn(root);
		await writeFile(
			join(
				root,
				"infra/app/.terraform/providers/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64/terraform-provider-neon_v1.0.0",
			),
			"modified-provider",
		);
		await expect(
			runFn("deploy", [
				"dev",
			]),
		).rejects.toThrow("marek-hanzal/neon provider binary missing or changed");
		expect(
			(await callsFn()).some(
				(call) => call.args[0] === "bunny" || call.args[0] === "-chdir=infra/app",
			),
		).toBe(false);
	});

	it.each([
		"infra-info",
		"api-info",
		"infra-unlock",
	])("reads state through %s without installed provider artifacts", async (command) => {
		await rm(join(root, ".out/terraform/mirror"), {
			recursive: true,
		});
		await rm(join(root, "infra/app/.terraform/providers"), {
			recursive: true,
		});
		await runFn(
			command,
			command === "infra-unlock"
				? [
						"dev",
						"00000000-0000-0000-0000-000000000001",
					]
				: [
						"dev",
					],
		);
		expect(
			(await callsFn()).some(
				(call) => call.args.includes("output") || call.args.includes("force-unlock"),
			),
		).toBe(true);
	});

	it("repairs only installed custom provider caches without Terraform or backend access", async () => {
		const cache = join(
			root,
			"infra/app/.terraform/providers/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64/terraform-provider-neon_v1.0.0",
		);
		await writeFile(cache, "old-provider-cache");
		await rm(join(root, "infra/secrets.enc.json"));
		await rm(join(root, "infra/app/.terraform/terraform.tfstate"));
		await runFn("infra-provider-install");
		expect(await readFile(cache, "utf8")).toBe("fixture-provider");
		expect((await callsFn()).every((call) => call.args[0] === "curl")).toBe(true);
	});

	it("uses admitted runtime cache bytes without requiring a mirror or source checkout", async () => {
		await rm(join(root, ".out/terraform/mirror"), {
			recursive: true,
		});
		await runFn("infra-plan", [
			"dev",
		]);
		expect((await callsFn()).some((call) => call.args.includes("plan"))).toBe(true);
	});

	it("rechecks initialized cache before the targeted Resend apply", async () => {
		await writeFile(
			join(
				root,
				"infra/app/.terraform/providers/registry.terraform.io/marek-hanzal/script/1.0.0/darwin_arm64/terraform-provider-script_v1.0.0",
			),
			"changed-cache",
		);
		await expect(
			runFn("infra-init", [
				"dev",
			]),
		).rejects.toThrow("marek-hanzal/script provider binary missing or changed");
		expect((await callsFn()).some((call) => call.args.includes("init"))).toBe(true);
		expect((await callsFn()).some((call) => call.args.includes("apply"))).toBe(false);
	});

	it("propagates backend admission failure through API smoke command substitution", async () => {
		await rm(join(root, "infra/app/.terraform/terraform.tfstate"));
		await expect(
			runFn("api-smoke", [
				"dev",
			]),
		).rejects.toThrow("Backend missing or mismatched");
		expect(await callsFn()).toEqual([]);
	});

	it.each([
		[
			"Darwin",
			"arm64",
			"darwin_arm64",
		],
		[
			"Darwin",
			"x86_64",
			"darwin_amd64",
		],
		[
			"Linux",
			"x86_64",
			"linux_amd64",
		],
	])(
		"installs only pinned release bytes for %s %s without source checkouts",
		async (os, arch, platform) => {
			await rm(join(root, ".out/terraform/mirror"), {
				recursive: true,
			});
			await runFn("infra-provider-install", [], {
				PROVIDER_HOST_ARCH: arch,
				PROVIDER_HOST_OS: os,
			});
			const downloads = (await callsFn()).filter((call) => call.args[0] === "curl");
			expect(downloads.map((call) => call.args.at(-1))).toEqual(
				[
					"neon",
					"script",
					"resend",
					"s3sync",
				].map(
					(name) =>
						`https://github.com/marek-hanzal/terraform-provider-${name}/releases/download/v1.0.0/terraform-provider-${name}_v1.0.0_${platform}`,
				),
			);
			for (const name of [
				"neon",
				"script",
				"resend",
				"s3sync",
			]) {
				const directory = join(
					root,
					`.out/terraform/mirror/registry.terraform.io/marek-hanzal/${name}/1.0.0`,
				);
				expect(await readdir(directory)).toEqual([
					platform,
				]);
				expect(
					await readFile(
						join(directory, platform, `terraform-provider-${name}_v1.0.0`),
						"utf8",
					),
				).toBe("fixture-provider");
			}
			const configText = await readFile(join(root, ".out/terraform/provider.tfrc"), "utf8");
			expect(configText).toContain(`${await realpath(root)}/.out/terraform/mirror`);
			expect(configText).toContain("registry.terraform.io/marek-hanzal/resend");
			expect(configText).toContain("registry.terraform.io/marek-hanzal/s3sync");
			expect((await callsFn()).some((call) => call.args[0] === "mise")).toBe(false);
			await expect(readFile(join(root, "git-calls.jsonl"))).rejects.toThrow();
		},
	);

	it.each([
		"corrupt",
		"missing",
	])(
		"preserves an installed artifact and removes the temporary file after a %s download",
		async (failure) => {
			const directory = join(
				root,
				".out/terraform/mirror/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64",
			);
			await expect(
				runFn("infra-provider-install", [], {
					FAIL_PROVIDER_DOWNLOAD: failure,
				}),
			).rejects.toThrow();
			expect(await readdir(directory)).toEqual([
				"terraform-provider-neon_v1.0.0",
			]);
			expect(await readFile(join(directory, "terraform-provider-neon_v1.0.0"), "utf8")).toBe(
				"fixture-provider",
			);
			await expect(readFile(join(root, ".out/terraform/provider.tfrc"))).rejects.toThrow();
		},
	);

	it("does not install corrupt release bytes into an empty mirror", async () => {
		await rm(join(root, ".out/terraform/mirror"), {
			recursive: true,
		});
		await expect(
			runFn("infra-provider-install", [], {
				FAIL_PROVIDER_DOWNLOAD: "corrupt",
			}),
		).rejects.toThrow("provider binary missing or changed");
		expect(
			await readdir(
				join(
					root,
					".out/terraform/mirror/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64",
				),
			),
		).toEqual([]);
	});

	it("rejects unsupported installation hosts before downloading", async () => {
		await expect(
			runFn("infra-provider-install", [], {
				PROVIDER_HOST_OS: "FreeBSD",
			}),
		).rejects.toThrow("macOS arm64/amd64 and Linux amd64 only");
		expect(await callsFn()).toEqual([]);
	});

	it("refreshes a changed exact pin from the previous lock with real Terraform and preserves other provider hashes", async () => {
		const terraform = (
			await execFileFn("mise", [
				"which",
				"terraform",
			])
		).stdout.trim();
		await mkdir(join(root, "infra/bootstrap"));
		await writeFile(join(root, "infra/bootstrap/main.tf"), "");
		await writeFile(join(root, "infra/bootstrap/.terraform.lock.hcl"), "");
		await writeFile(join(root, "infra/app/.terraform.lock.hcl"), "");
		const configFn = (version: string) => `terraform {
  required_providers {
    neon = { source = "marek-hanzal/neon", version = "= ${version}" }
    script = { source = "marek-hanzal/script", version = "= 1.0.0" }
    resend = { source = "marek-hanzal/resend", version = "= 1.0.0" }
    s3sync = { source = "marek-hanzal/s3sync", version = "= 1.0.0" }
  }
}`;
		await writeFile(join(root, "infra/app/main.tf"), configFn("1.0.0"));
		const environment = {
			SERAKKI_INFRA_REAL_TERRAFORM: terraform,
		};
		await runFn("infra-lock", [], environment);
		const lockPath = join(root, "infra/app/.terraform.lock.hcl");
		const before = await readFile(lockPath, "utf8");
		const providerBlockFn = (lock: string, name: string) =>
			lock
				.split(`provider "registry.terraform.io/marek-hanzal/${name}" {`)[1]
				?.split("\n}")[0];
		const manifestPath = join(root, "infra/provider/neon.json");
		const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
		await writeFile(
			manifestPath,
			JSON.stringify({
				...manifest,
				version: "1.1.0",
				release: "v1.1.0",
			}),
		);
		const binary = join(
			root,
			".out/terraform/mirror/registry.terraform.io/marek-hanzal/neon/1.1.0/darwin_arm64/terraform-provider-neon_v1.1.0",
		);
		await mkdir(join(binary, ".."), {
			recursive: true,
		});
		await copyFile(
			join(
				root,
				".out/terraform/mirror/registry.terraform.io/marek-hanzal/neon/1.0.0/darwin_arm64/terraform-provider-neon_v1.0.0",
			),
			binary,
		);
		await writeFile(join(root, "infra/app/main.tf"), configFn("1.1.0"));
		await runFn("infra-lock", [], environment);
		const after = await readFile(lockPath, "utf8");
		expect(providerBlockFn(before, "neon")).toContain('version     = "1.0.0"');
		expect(providerBlockFn(after, "neon")).toContain('version     = "1.1.0"');
		for (const name of [
			"script",
			"resend",
			"s3sync",
		])
			expect(providerBlockFn(after, name)).toBe(providerBlockFn(before, name));
	});

	it("locks custom providers for the installed host without requiring cross-platform binaries", async () => {
		await writeFile(join(root, "infra/app/main.tf"), "");
		await writeFile(join(root, "infra/app/.terraform.lock.hcl"), "fixture-lock");
		await mkdir(join(root, "infra/bootstrap"));
		await writeFile(join(root, "infra/bootstrap/main.tf"), "");
		await writeFile(join(root, "infra/bootstrap/.terraform.lock.hcl"), "fixture-lock");
		await runFn("infra-lock");
		const locks = (await callsFn()).filter(
			(call) =>
				call.args.includes("lock") &&
				call.args.some((arg) => arg.startsWith("-fs-mirror=")),
		);
		expect(locks.map((call) => call.args.at(-1))).toEqual([
			"marek-hanzal/neon",
			"marek-hanzal/script",
			"marek-hanzal/resend",
			"marek-hanzal/s3sync",
		]);
		for (const lock of locks)
			expect(lock.args.filter((arg) => arg.startsWith("-platform="))).toEqual([
				"-platform=darwin_arm64",
			]);
	});

	it("rejects a changed standalone provider before cloud access", async () => {
		await prepareDeployFn(root);
		await writeFile(
			join(
				root,
				"infra/app/.terraform/providers/registry.terraform.io/marek-hanzal/script/1.0.0/darwin_arm64/terraform-provider-script_v1.0.0",
			),
			"changed",
		);
		await expect(
			runFn("deploy", [
				"dev",
			]),
		).rejects.toThrow("marek-hanzal/script provider binary missing or changed");
		expect(
			(await callsFn()).some(
				(call) => call.args[0] === "bunny" || call.args[0] === "-chdir=infra/app",
			),
		).toBe(false);
	});

	it("keeps a failed Terraform publication fatal after local artifact admission", async () => {
		await prepareDeployFn(root);
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_TERRAFORM_APPLY: "1",
				},
			),
		).rejects.toMatchObject({
			code: 17,
		});
		const calls = await callsFn();
		const admission = calls.filter((call) => call.args.includes("web-deployment"));
		expect(admission).toHaveLength(2);
		expect(admission.every((call) => Object.keys(call.env).length === 0)).toBe(true);
		expect(calls.at(-1)?.args).toContain("apply");
	});

	it("keeps the preview listener behind successful migration execution", async () => {
		await runFn(
			"web-migration-build",
			[
				"preview",
			],
			{
				FAIL_LOCAL_MIGRATION: "1",
			},
		);
		await expect(runFn("preview-web-app")).rejects.toThrow();
		const builds = (await callsFn()).filter((call) => call.args[0] === "vite");
		expect(builds).toHaveLength(1);
		expect(builds[0]?.args).toContain("src/application-build/config/MigrationViteConfig.ts");
	});

	it.each([
		"app",
		"migration",
	])("keeps failed %s builds ahead of every upload", async (target) => {
		await prepareDeployFn(root);
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_WEB_BUILD: target,
				},
			),
		).rejects.toThrow();
		expect((await callsFn()).some((call) => call.args[0] === "-chdir=infra/app")).toBe(false);
	});

	it.each([
		"infra-plan",
		"infra-apply",
		"web-publish-plan",
	])("re-admits prepared files before %s obtains cloud credentials", async (command) => {
		await prepareDeployFn(root);
		await runFn("web-build", [
			"dev",
		]);
		await writeFile(join(root, "calls.jsonl"), "");
		await expect(
			runFn(
				command,
				[
					"dev",
				],
				{
					FAIL_WEB_PREPARE: "1",
				},
			),
		).rejects.toMatchObject({
			code: 17,
		});
		const calls = await callsFn();
		expect(calls).toHaveLength(1);
		expect(calls[0]?.args).toContain("web-deployment");
		expect(calls[0]?.env).toEqual({});
	});

	it("does not read a changed command file after a long deploy returns", async () => {
		await prepareDeployFn(root);
		// Another thread can grow Argcfile while Bash is waiting inside its final dispatch.
		const tail = "\nprintf '%s\\n' \"$root\"\n";
		await runFn(
			"deploy",
			[
				"dev",
			],
			{
				RESEND_API_KEY: "inherited-resend-key",
				APPLY_ARGC_APPEND: tail,
			},
		);
		expect((await callsFn()).at(-1)?.args).toContain("apply");
		expect((await readFile(join(root, "Argcfile.sh"), "utf8")).endsWith(tail)).toBe(true);
	});

	it("builds the native Start host with current Site metadata and ignores inherited cloud selection", async () => {
		await prepareDeployFn(root);
		await runFn("start-build", [], {
			SERAKKI_HOST: "cloud",
			SERAKKI_ASSET_ORIGIN: "https://cdn.example.test",
			SERAKKI_AUTH_SECRET: "inherited-session-secret",
			SERAKKI_PREMIUM_KEY: "inherited-premium-key",
		});
		const calls = await callsFn();
		expect(calls.map((call) => call.args[0])).toEqual([
			"tsx",
			"vite",
		]);
		expect(calls[0]?.args).toContain("src/site-build/main.ts");
		expect(calls[1]?.env.SERAKKI_HOST).toBe("local");
		expect(calls[1]?.env.SERAKKI_ASSET_ORIGIN).toBeUndefined();
		expect(
			calls.every(
				(call) =>
					call.env.SERAKKI_AUTH_SECRET === undefined &&
					call.env.SERAKKI_PREMIUM_KEY === undefined,
			),
		).toBe(true);
	});

	it("keeps the premium signing key out of direct website preparation and build processes", async () => {
		await prepareDeployFn(root);
		await runFn(
			"app-build",
			[
				"local",
			],
			{
				SERAKKI_PREMIUM_KEY: "inherited-premium-key",
				SERAKKI_CATALOG_STORAGE: "inherited-catalog-key",
			},
		);
		const builds = (await callsFn()).filter((call) =>
			[
				"tsx",
				"vite",
				"tsc",
			].includes(call.args[0] ?? ""),
		);
		expect(builds).toHaveLength(2);
		expect(builds.every((call) => call.env.SERAKKI_PREMIUM_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.SERAKKI_CATALOG_STORAGE === undefined)).toBe(true);
	});

	it("builds and admits files without credentials before Terraform owns the complete publication", async () => {
		await prepareDeployFn(root);
		await runFn(
			"deploy",
			[
				"dev",
			],
			{
				RESEND_API_KEY: "inherited-resend-key",
				S3SYNC_ACCESS_KEY: "inherited-s3sync-access-key",
				S3SYNC_SECRET_KEY: "inherited-s3sync-secret-key",
				SERAKKI_AUTH_SECRET: "inherited-session-secret",
				SERAKKI_PREMIUM_KEY: "inherited-premium-key",
				SERAKKI_CATALOG_STORAGE: "inherited-catalog-key",
				STRIPE_SECRET_KEY: "inherited-stripe-secret",
				STRIPE_PUBLIC_KEY: "inherited-stripe-public",
				STRIPE_API_KEY: "inherited-stripe-provider-key",
			},
		);
		const calls = await callsFn();
		const builds = calls.filter((call) =>
			[
				"tsx",
				"vite",
				"tsc",
				"depcruise",
			].includes(call.args[0] ?? ""),
		);
		expect(builds.filter((call) => call.args[0] === "vite")).toHaveLength(2);
		expect(builds.every((call) => call.env.BUNNYNET_API_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.RESEND_API_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.S3SYNC_ACCESS_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.S3SYNC_SECRET_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.SERAKKI_AUTH_SECRET === undefined)).toBe(true);
		expect(builds.every((call) => call.env.SERAKKI_PREMIUM_KEY === undefined)).toBe(true);
		expect(builds.every((call) => call.env.SERAKKI_CATALOG_STORAGE === undefined)).toBe(true);
		expect(
			builds.every(
				(call) =>
					call.env.STRIPE_SECRET_KEY === undefined &&
					call.env.STRIPE_PUBLIC_KEY === undefined &&
					call.env.STRIPE_API_KEY === undefined,
			),
		).toBe(true);
		const admission = calls.filter((call) => call.args.includes("web-deployment"));
		expect(admission).toHaveLength(2);
		const directory = join(await realpath(root), ".out/web/dev");
		for (const call of admission) {
			expect(call.args).toEqual([
				"tsx",
				"src/serakki-utils/serakki-utils.ts",
				"web-deployment",
				"--environment",
				"dev",
				"--output",
				directory,
				"--publication",
				join(await realpath(root), ".out/web-data/dev/publication.json"),
			]);
			expect(call.env).toEqual({});
		}
		const applyIndex = calls.findIndex((call) => call.args.includes("apply"));
		expect(applyIndex).toBe(calls.length - 1);
		expect(calls[applyIndex]?.env).toMatchObject({
			TF_WORKSPACE: "dev",
			BUNNYNET_API_KEY: "fixture-provider-key",
		});
		for (const call of admission) expect(calls.indexOf(call)).toBeLessThan(applyIndex);
		const deployment = WebDeploymentSchema.parse(
			JSON.parse(await readFile(join(directory, "deployment.json"), "utf8")),
		);
		expect(deployment.environment).toBe("dev");
		expect(deployment.files.public[deployment.receipt]).toBeDefined();
		expect(deployment.files.public["website/pack.json"]).toBeDefined();
		expect(deployment.files.public["catalog.json"]).toBeDefined();
		expect(deployment.files.public["serakki/pack.json"]).toBeUndefined();
		expect(deployment.files.premium["serakki/pack.json"]).toBeDefined();
		expect(deployment.files.premium["catalog.json"]).toBeDefined();
		expect(deployment.files.community["catalog.json"]).toBeDefined();
		expect(calls.some((call) => call.args.includes("output") || call.args[0] === "bunny")).toBe(
			false,
		);
	});
	it.each([
		"dev",
		"prod",
	])(
		"builds and plans %s publication in Terraform using its own origins without rebuilding or applying",
		async (environment) => {
			await prepareDeployFn(root);
			await runFn("web-build", [
				environment,
			]);
			const build = (await callsFn()).find((call) => call.args[0] === "vite");
			const suffix = environment === "dev" ? ".dev.example.test" : ".example.test";
			expect(build?.env).toMatchObject({
				SERAKKI_APP_ORIGIN:
					environment === "dev" ? "https://dev.example.test" : "https://example.test",
				SERAKKI_ASSET_ORIGIN: `https://cdn${suffix}`,
				SERAKKI_HOST: "cloud",
				SERAKKI_PUBLIC_ORIGIN: `https://public${suffix}`,
				SERAKKI_PREMIUM_ORIGIN: `https://premium${suffix}`,
				SERAKKI_COMMUNITY_ORIGIN: `https://community${suffix}`,
				VITE_SERAKKI_CATALOG_URLS: JSON.stringify([
					`https://public${suffix}`,
					`https://premium${suffix}`,
					`https://community${suffix}`,
				]),
			});
			expect(
				(await callsFn()).find((call) => call.args.includes("web-publication"))?.args,
			).toContain(`https://community${suffix}`);
			await writeFile(join(root, "calls.jsonl"), "");
			await runFn("web-publish-plan", [
				environment,
			]);
			const calls = await callsFn();
			const admission = calls.find((call) => call.args.includes("web-deployment"));
			expect(admission?.env).toEqual({});
			expect(admission?.args).toContain(environment);
			const plan = calls.find((call) => call.args.includes("plan"));
			expect(plan?.args).toContain(
				`-out=${join(await realpath(root), `.out/terraform/plan-${environment}.tfplan`)}`,
			);
			expect(plan?.env).toMatchObject({
				TF_WORKSPACE: environment,
				BUNNYNET_API_KEY: "fixture-provider-key",
			});
			expect(calls.findIndex((call) => call.args.includes("plan"))).toBeGreaterThan(
				calls.findIndex((call) => call === admission),
			);
			const deployment = WebDeploymentSchema.parse(
				JSON.parse(
					await readFile(join(root, `.out/web/${environment}/deployment.json`), "utf8"),
				),
			);
			expect(deployment.environment).toBe(environment);
			expect(
				calls.some((call) => call.args.includes("apply") || call.args[0] === "vite"),
			).toBe(false);
		},
	);
	it.each([
		"local",
		"preview",
	])("selects %s catalog origins without obtaining cloud credentials", async (environment) => {
		await prepareDeployFn(root);
		await runFn("app-build", [
			environment,
		]);
		const build = (await callsFn()).find((call) => call.args[0] === "vite");
		const origins =
			environment === "local"
				? [
						"http://127.0.0.1:4178",
						"http://127.0.0.1:4179",
						"http://127.0.0.1:4180",
					]
				: [
						"https://public.dev.example.test",
						"https://premium.dev.example.test",
						"https://community.dev.example.test",
					];
		expect(build?.env).toMatchObject({
			SERAKKI_PUBLIC_ORIGIN: origins[0],
			SERAKKI_PREMIUM_ORIGIN: origins[1],
			SERAKKI_COMMUNITY_ORIGIN: origins[2],
			VITE_SERAKKI_CATALOG_URLS: JSON.stringify(origins),
		});
		expect(
			(await callsFn()).every((call) => call.args[0] === "vite" || call.args[0] === "tsx"),
		).toBe(true);
	});
});
