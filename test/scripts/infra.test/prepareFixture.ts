import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export const backend = {
	type: "s3",
	config: {
		bucket: "fixture-state",
		key: "app/terraform.tfstate",
		region: "de",
		endpoints: {
			s3: "https://de-s3.storage.bunnycdn.com",
		},
		workspace_key_prefix: "workspaces",
	},
};
const workspaces = {
	dev: {
		auth: {
			limit: 250,
		},
		neon: {
			org: "fixture-dev-org",
		},
		prefix: "fixture",
		domain: "example.test",
		dns_zone_id: 925582,
		dns: {
			site: {
				name: "dev",
				type: "PullZone",
			},
			cdn: {
				name: "cdn.dev",
				type: "CNAME",
			},
			public: {
				name: "public.dev",
				type: "CNAME",
			},
			premium: {
				name: "premium.dev",
				type: "CNAME",
			},
			community: {
				name: "community.dev",
				type: "CNAME",
			},
			api: {
				name: "api.dev",
				type: "CNAME",
			},
		},
	},
	prod: {
		neon: {
			org: "fixture-prod-org",
		},
		prefix: "production-fixture",
		domain: "example.test",
		dns_zone_id: 925582,
		dns: {
			site: {
				name: "",
				type: "PullZone",
			},
			cdn: {
				name: "cdn",
				type: "CNAME",
			},
			public: {
				name: "public",
				type: "CNAME",
			},
			premium: {
				name: "premium",
				type: "CNAME",
			},
			community: {
				name: "community",
				type: "CNAME",
			},
			api: {
				name: "api",
				type: "CNAME",
			},
		},
	},
};
export const prepareDeployFn = async (root: string) => {
	await writeFile(join(root, "vite.config.ts"), "export default {};\n");
	await writeFile(join(root, "EULA.md"), "license");
	await writeFile(join(root, "PRIVACY.md"), "privacy");
};

export const fixtureIdentityFn = (root: string, environment = "dev") =>
	`${root}-config/sops/age/serakki.${environment}.agekey`;

export const prepareFixtureFn = async (root: string) => {
	await mkdir(join(root, "bin"));
	await mkdir(join(root, "infra/app/.terraform"), {
		recursive: true,
	});
	await mkdir(join(root, "infra/bootstrap/.terraform"), {
		recursive: true,
	});
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await writeFile(
		join(root, "real-argc"),
		execFileSync(
			"which",
			[
				"argc",
			],
			{
				encoding: "utf8",
			},
		).trim(),
	);
	await mkdir(join(root, "infra/provider"), {
		recursive: true,
	});
	for (const [name, config] of [
		[
			"neon",
			"provider/neon.json",
		],
		[
			"script",
			"provider/script.json",
		],
		[
			"resend",
			"provider/resend.json",
		],
		[
			"s3sync",
			"provider/s3sync.json",
		],
	]) {
		const binary = join(
			root,
			`.out/terraform/mirror/registry.terraform.io/marek-hanzal/${name}/1.0.0/darwin_arm64/terraform-provider-${name}_v1.0.0`,
		);
		await mkdir(join(binary, ".."), {
			recursive: true,
		});
		await writeFile(binary, "fixture-provider");
		await chmod(binary, 0o755);
		const cached = join(
			root,
			`infra/app/.terraform/providers/registry.terraform.io/marek-hanzal/${name}/1.0.0/darwin_arm64/terraform-provider-${name}_v1.0.0`,
		);
		await mkdir(join(cached, ".."), {
			recursive: true,
		});
		await copyFile(binary, cached);
		await writeFile(
			join(root, "infra", config),
			JSON.stringify({
				commit: "fixture-commit",
				repository: `https://github.com/marek-hanzal/terraform-provider-${name}`,
				release: "v1.0.0",
				source: `marek-hanzal/${name}`,
				version: "1.0.0",
				sha256: {
					darwin_arm64: createHash("sha256").update("fixture-provider").digest("hex"),
					darwin_amd64: createHash("sha256").update("fixture-provider").digest("hex"),
					linux_amd64: createHash("sha256").update("fixture-provider").digest("hex"),
					windows_amd64: "unused-cross-platform-digest",
				},
			}),
		);
	}
	await writeFile(join(root, "calls.jsonl"), "");
	await writeFile(
		join(root, "infra/backend.json"),
		JSON.stringify({
			bucket: "fixture-state",
			region: "de",
			zone_id: 7,
		}),
	);
	await writeFile(join(root, "infra/workspace.json"), JSON.stringify(workspaces));
	await writeFile(
		join(root, "infra/app/.terraform/terraform.tfstate"),
		JSON.stringify({
			backend,
		}),
	);
	await writeFile(
		join(root, "infra/bootstrap/.terraform/terraform.tfstate"),
		JSON.stringify({
			backend: {
				...backend,
				config: {
					...backend.config,
					key: "bootstrap/terraform.tfstate",
				},
			},
		}),
	);
	await writeFile(
		join(root, ".state-zone.json"),
		JSON.stringify([
			{
				Name: "fixture-state",
				Id: 7,
			},
		]),
	);

	for (const environment of [
		"dev",
		"prod",
	]) {
		const prefix = environment === "dev" ? "fixture" : "fixture-prod";
		await mkdir(join(fixtureIdentityFn(root, environment), ".."), {
			recursive: true,
		});
		await writeFile(
			fixtureIdentityFn(root, environment),
			environment === "dev" ? "AGE-SECRET-KEY-FIXTURE\n" : "AGE-SECRET-KEY-PROD-FIXTURE\n",
		);
		await writeFile(
			join(root, `infra/secrets.${environment}.enc.json`),
			JSON.stringify({
				BUNNYNET_API_KEY: `${prefix}-provider-key`,
				NEON_API_KEY: `${prefix}-neon-key`,
				RESEND_API_KEY: `${prefix}-resend-key`,
				STRIPE_API_KEY: `${prefix}-stripe-key`,
				STRIPE_PUBLIC_KEY: `${prefix}-publishable-key`,
				AWS_ACCESS_KEY_ID: `${prefix}-state`,
				AWS_SECRET_ACCESS_KEY: `${prefix}-state-secret`,
				AWS_REGION: "de",
			}),
		);
	}
	for (const tool of [
		"argc",
		"docker",
		"npm",
		"sops",
		"age-keygen",
		"terraform",
		"vite",
		"tsx",
		"tsc",
		"depcruise",
		"bunny",
		"curl",
		"git",
		"gh",
		"mise",
		"srvx",
		"portless",
		"uname",
		"osascript",
	]) {
		const destination = join(root, "bin", tool);
		if (tool === "uname")
			await writeFile(
				destination,
				'#!/bin/sh\ncase "$1" in -m) printf "arm64\\n" ;; *) printf "Darwin\\n" ;; esac\n',
			);
		else await copyFile(resolve("test/scripts/infra.test/command.mjs"), destination);
		await chmod(destination, 0o755);
	}
};
