import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { it } from "vitest";

it("verifies offline proofs and rejects tampering in the shipped Electron runtime", async () => {
	const electronPath: string = createRequire(import.meta.url)("electron");
	await promisify(execFile)(
		electronPath,
		[
			"--import",
			"tsx",
			"test/serapack-artifact/fx/verifySerapackProvenanceFx.test/electron.ts",
		],
		{
			env: {
				...process.env,
				ELECTRON_RUN_AS_NODE: "1",
			},
			timeout: 15_000,
		},
	);
}, 20_000);
