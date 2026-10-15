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
const app = {
	dev: {
		prefix: "fixture",
		domain: "example.test",
		dns_zone_id: 925582,
		dns: {
			site: {
				name: "dev",
				type: "PullZone",
			},
			my: {
				name: "my.dev",
				type: "CNAME",
			},
			studio: {
				name: "studio.dev",
				type: "CNAME",
			},
			game: {
				name: "game.dev",
				type: "CNAME",
			},
			pack: {
				name: "pack.dev",
				type: "CNAME",
			},
			api: {
				name: "api.dev",
				type: "CNAME",
			},
		},
	},
	prod: {
		prefix: "production-fixture",
		domain: "example.test",
		dns_zone_id: 925582,
		dns: {
			site: {
				name: "",
				type: "PullZone",
			},
			my: {
				name: "my",
				type: "CNAME",
			},
			studio: {
				name: "studio",
				type: "CNAME",
			},
			game: {
				name: "game",
				type: "CNAME",
			},
			pack: {
				name: "pack",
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
	for (const target of [
		"site",
		"my",
		"studio",
		"game",
		"api",
	]) {
		await mkdir(join(root, "web", target), {
			recursive: true,
		});
		await writeFile(join(root, "web", target, "index.html"), "<html>Hello</html>");
	}
};

export const prepareFixtureFn = async (root: string) => {
	await mkdir(join(root, "bin"));
	await mkdir(join(root, "infra/app/.terraform"), {
		recursive: true,
	});
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	for (const [name, config] of [
		[
			"neon",
			"provider.json",
		],
		[
			"script",
			"script-provider.json",
		],
		[
			"resend",
			"resend-provider.json",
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
	await mkdir(join(root, "node_modules/fflate/esm"), {
		recursive: true,
	});
	for (const file of [
		"package.json",
		"esm/index.mjs",
	]) {
		await copyFile(
			resolve("node_modules/fflate", file),
			join(root, "node_modules/fflate", file),
		);
	}
	await writeFile(join(root, "calls.jsonl"), "");
	await writeFile(
		join(root, "infra/backend.json"),
		JSON.stringify({
			bucket: "fixture-state",
			region: "de",
		}),
	);
	await writeFile(join(root, "infra/app.json"), JSON.stringify(app));
	await writeFile(
		join(root, "infra/app/.terraform/terraform.tfstate"),
		JSON.stringify({
			backend,
		}),
	);
	await writeFile(
		join(root, "infra/secrets.enc.json"),
		JSON.stringify({
			BUNNYNET_API_KEY: "fixture-provider-key",
			NEON_API_KEY: "fixture-neon-key",
			RESEND_API_KEY: "fixture-resend-key",
			STRIPE_SECRET_KEY: "fixture-stripe-secret",
			STRIPE_PUBLIC_KEY: "fixture-stripe-public",
			AWS_ACCESS_KEY_ID: "fixture-state",
			AWS_SECRET_ACCESS_KEY: "fixture-state-secret",
			AWS_REGION: "de",
			TF_VAR_state_zone_id: "7",
		}),
	);
	for (const tool of [
		"npm",
		"sops",
		"terraform",
		"vite",
		"tsx",
		"tsc",
		"depcruise",
		"bunny",
		"curl",
		"git",
		"mise",
		"docker",
		"portless",
		"uname",
		"osascript",
		"python3",
	]) {
		const destination = join(root, "bin", tool);
		await copyFile(resolve("test/scripts/infra.test/command.mjs"), destination);
		await chmod(destination, 0o755);
	}
};

export const prepareMailCutoverFn = async (root: string) => {
	const records = {
		"101": {
			Type: 2,
			Name: "webmail",
			Value: "old.example.test",
		},
		"102": {
			Type: 4,
			Name: "",
			Value: "old-mx.example.test",
		},
		"103": {
			Type: 3,
			Name: "_dmarc",
			Value: "v=DMARC1; p=none;",
		},
	};
	const snapshot = {
		domain: "serakki.dev",
		zone: 925582,
		incoming_mx_id: "102",
		dmarc_id: "103",
		records: Object.fromEntries(
			Object.entries(records).map(([id, record]) => [
				id,
				{
					...record,
					Ttl: 3600,
					Priority: 0,
					Port: 0,
					Weight: 0,
					Accelerated: false,
				},
			]),
		),
	};
	await writeFile(join(root, "infra/mail-cutover.json"), JSON.stringify(snapshot));
	await writeFile(
		join(root, "infra/app.json"),
		JSON.stringify({
			dev: {
				...app.dev,
				domain: snapshot.domain,
			},
			prod: {
				...app.prod,
				domain: snapshot.domain,
			},
		}),
	);
	await writeFile(
		join(root, "resend-domain.json"),
		JSON.stringify({
			name: "serakki.dev",
			status: "pending",
			records: [
				{
					record: "Receiving",
					type: "MX",
					name: "serakki.dev",
					value: "inbound.resend.example",
				},
			],
		}),
	);
	await writeFile(
		join(root, "dns-live.json"),
		JSON.stringify([
			...Object.entries(snapshot.records).map(([id, record]) => ({
				Id: Number(id),
				...record,
			})),
			{
				Id: 104,
				Type: 3,
				Name: "",
				Value: "google-site-verification=fixture",
			},
		]),
	);
	for (const environment of [
		"dev",
		"prod",
	])
		await writeFile(
			join(root, `dns-state-${environment}.json`),
			JSON.stringify({
				resources: [],
			}),
		);
	return snapshot;
};
