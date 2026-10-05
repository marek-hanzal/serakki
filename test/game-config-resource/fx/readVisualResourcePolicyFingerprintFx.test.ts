import { Effect } from "effect";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readVisualResourcePolicyFingerprintFx } from "~/game-config-resource/fx/readVisualResourcePolicyFingerprintFx";

it("policy identity follows exact conversion bytes without depending on the checkout location", async () => {
	const temporary = await mkdtemp(join(tmpdir(), "serakki-resize-policy-"));
	try {
		const files = [
			"fx/resizeVisualResourceFileFx.ts",
			"fx/writeCachedVisualResourceFx.ts",
			"constant/ArtworkLimits.ts",
		];
		const roots = [
			join(temporary, "first"),
			join(temporary, "second"),
		];
		for (const root of roots) {
			await mkdir(join(root, "fx"), {
				recursive: true,
			});
			await mkdir(join(root, "constant"));
			for (const file of files) await writeFile(join(root, file), `original ${file}`);
		}
		const original = await Effect.runPromise(readVisualResourcePolicyFingerprintFx(roots[0]));
		expect(await Effect.runPromise(readVisualResourcePolicyFingerprintFx(roots[1]))).toBe(
			original,
		);
		for (const file of files) {
			await writeFile(join(roots[1], file), `changed ${file}`);
			expect(
				await Effect.runPromise(readVisualResourcePolicyFingerprintFx(roots[1])),
			).not.toBe(original);
			await writeFile(join(roots[1], file), `original ${file}`);
		}
	} finally {
		await rm(temporary, {
			recursive: true,
			force: true,
		});
	}
});
