import { Effect } from "effect";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const netFetch = vi.hoisted(() => vi.fn());

vi.mock("electron", () => ({
	net: {
		fetch: netFetch,
	},
}));

import { createGameResourceProtocolFx } from "~electron/main/createGameResourceProtocolFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { InstallationSchema } from "~electron/main/serapack/schema/InstallationSchema";
import { installSerapackFileFx } from "~electron/main/serapack/installSerapackFileFx";
import { createTestSerapack } from "~test/serapack-support/fx/createTestSerapack";

let root = "";

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-game-resource-"));
	netFetch.mockReset();
});

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

describe("Game resource protocol", () => {
	it.each([
		"package:image",
		"..",
		"\ud800",
	])(
		"serves exact package %j and resource identities with media byte ranges",
		async (packageId) => {
			const resourceUid = "image:\udc00";
			const contentHash = "a".repeat(64);
			const installationRoot = join(
				root,
				encodeGameProjectFileStemFn(packageId),
				contentHash,
			);
			await mkdir(join(installationRoot, "resources"), {
				recursive: true,
			});
			await writeFile(join(installationRoot, "resources", "000000"), "abcdef");
			await writeFile(
				join(installationRoot, "installation.json"),
				JSON.stringify({
					packageId,
					contentHash,
					resources: [
						{
							uid: resourceUid,
							type: "image",
							path: "resources/000000",
							size: 6,
							metadata: {
								title: "Range image",
							},
						} satisfies InstallationSchema.Type["resources"][number],
					],
				}),
			);
			netFetch.mockResolvedValue(
				new Response("bc", {
					status: 200,
				}),
			);
			const protocol = await Effect.runPromise(
				createGameResourceProtocolFx({
					installationsRoot: root,
					isTrustedUrlFn: () => true,
				}),
			);
			const url = `serakki://app/game/resource?packageId=${encodeURIComponent(JSON.stringify(packageId))}&contentHash=${contentHash}&resourceUid=${encodeURIComponent(JSON.stringify(resourceUid))}`;

			const response = await Effect.runPromise(
				protocol.handleRequestFx(
					new Request(url, {
						headers: {
							Origin: "serakki://app",
							Range: "bytes=1-2",
						},
					}),
				),
			);

			expect(response.status).toBe(206);
			expect(response.headers.get("Accept-Ranges")).toBe("bytes");
			expect(response.headers.get("Content-Range")).toBe("bytes 1-2/6");
			expect(response.headers.get("Content-Length")).toBe("2");
			expect(response.headers.get("Content-Type")).toBe("image/avif");
			expect(response.headers.get("Access-Control-Allow-Origin")).toBe("serakki://app");
			expect(response.headers.get("Vary")).toBe("Origin");
			expect(await response.text()).toBe("bc");
			expect(netFetch).toHaveBeenCalledWith(
				expect.stringMatching(/^file:/),
				expect.objectContaining({
					headers: {
						Range: "bytes=1-2",
					},
				}),
			);
		},
	);

	it("serves Artwork from fresh and cached metadata-bearing Serapack installations", async () => {
		const packageId = "package:protocol";
		const serapackPath = join(root, "source.serapack");
		const installationsRoot = join(root, "installed");
		await writeFile(serapackPath, createTestSerapack(undefined, packageId));
		netFetch.mockImplementation(
			async (url: string) => new Response(Uint8Array.from(await readFile(new URL(url)))),
		);
		const protocol = await Effect.runPromise(
			createGameResourceProtocolFx({
				installationsRoot,
				isTrustedUrlFn: () => true,
			}),
		);
		for (let attempt = 0; attempt < 2; attempt += 1) {
			const installed = await Effect.runPromise(
				installSerapackFileFx({
					serapackPath,
					installationsRoot,
					expectedPackageId: packageId,
					runtime: "mini",
				}),
			);
			const resource = installed.resources.find(({ uid }) => uid === "asset-water");
			if (resource === undefined) throw new Error("Missing installed Artwork.");
			const url = new URL("serakki://app/game/resource");
			url.searchParams.set("packageId", JSON.stringify(packageId));
			url.searchParams.set("contentHash", installed.contentHash);
			url.searchParams.set("resourceUid", JSON.stringify(resource.uid));
			const response = await Effect.runPromise(protocol.handleRequestFx(new Request(url)));
			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe("image/avif");
			expect(new Uint8Array(await response.arrayBuffer())).toEqual(
				Uint8Array.from(await readFile(resource.path)),
			);
		}
		expect(netFetch).toHaveBeenCalledTimes(2);
	});
});
