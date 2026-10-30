import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { match } from "ts-pattern";
import {
	createCloudFixtureFn,
	appOrigin,
} from "~test/authentication/http/CloudServerFns.test/fixture";
import { packFn } from "~test/pack-catalog/fx/readPackCatalogFx.test/fixture";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import type { StoragePackCatalog } from "~/pack-catalog/service/StoragePackCatalog";

it("records only admitted cloud pack acquisition for its account and canonical Board URL, and withholds content on audit failure", async () => {
	const publicSource = "https://public.example.test/";
	const premiumSource = "https://premium.example.test/";
	const communitySource = "https://community.example.test/";
	const exactId = "pack.with.dot /%?#";
	const entries = [
		{
			source: publicSource,
			id: "serakki-mini",
		},
		{
			source: premiumSource,
			id: "serakki",
		},
		{
			source: communitySource,
			id: exactId,
		},
	].map(({ source, id }) => ({
		source,
		entry: {
			pack: GamePackSchema.parse(packFn(id)),
			hash: "a".repeat(64),
			packUrl: `${source}${encodeURIComponent(id)}/pack.json`,
		},
	}));
	const storage: StoragePackCatalog = {
		sources: [
			publicSource,
			premiumSource,
			communitySource,
		],
		readProjectFx: (source, id) =>
			Effect.succeed(
				entries.find(
					(value) => value.source === source && value.entry.pack.projectId === id,
				)?.entry,
			),
		readSourceFx: (url, projects) =>
			Effect.succeed({
				url,
				channel: match(url)
					.with(premiumSource, () => "premium" as const)
					.with(communitySource, () => "community" as const)
					.otherwise(() => "public" as const),
				packs: entries
					.filter(
						({ source, entry }) =>
							source === url &&
							!projects?.exclude?.includes(entry.pack.projectId) &&
							(projects?.include === undefined ||
								projects.include.includes(entry.pack.projectId)),
					)
					.map(({ entry }) => entry),
			}),
		readFx: () => Effect.die("Game must not read the Hub projection."),
	};
	vi.doMock("~/pack-catalog/fx/createStoragePackCatalogFx", () => ({
		createStoragePackCatalogFx: () => Effect.succeed(storage),
	}));
	vi.stubEnv("SERAKKI_PUBLIC_ORIGIN", publicSource);
	vi.stubEnv("SERAKKI_PREMIUM_ORIGIN", premiumSource);
	vi.stubEnv("SERAKKI_PREMIUM_KEY", "fixture-key");
	vi.stubEnv("SERAKKI_COMMUNITY_ORIGIN", communitySource);
	const features = [
		"mini",
		"serapack-mini",
		"serakki",
		"serapack-serakki",
	];
	try {
		const fixture = await createCloudFixtureFn({
			user: "player-a",
			connectionString: "postgresql://missing@127.0.0.1:1/missing",
			mockUserAdmission: true,
			features,
		});
		const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
		const { gamesReadFn } = await import("~/game-catalog/serverfn/gamesReadFn");
		const { gamesListFn } = await import("~/game-catalog/serverfn/gamesListFn");
		const cloud = await fixture.runtime.runPromise(CloudBackend);
		const noticeFn = vi.spyOn(cloud.contracts, "requireNoticeFx").mockReturnValue(Effect.void);
		const { PurchaseContractNoticeError } = await import(
			"~/purchase-contract/error/PurchaseContractNoticeError"
		);
		const contentReadFn = vi.spyOn(storage, "readProjectFx");
		const auditFn = vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
			rows: [],
		});
		const readFn = (packageId: string) =>
			fixture.invokeFn(gamesReadFn, {
				packageId,
			});
		noticeFn.mockReturnValueOnce(
			Effect.fail(
				new PurchaseContractNoticeError({
					reason: "pending",
				}),
			),
		);
		expect((await readFn("serakki")).status).toBe(409);
		expect(contentReadFn).not.toHaveBeenCalled();
		expect(auditFn).not.toHaveBeenCalled();
		expect((await fixture.invokeFn(gamesListFn)).status).toBe(200);
		expect((await readFn("missing")).status).toBe(200);
		expect(auditFn).not.toHaveBeenCalled();
		for (const packageId of [
			"serakki-mini",
			"serakki",
			exactId,
			"serakki",
		]) {
			const noticesBeforeRead = noticeFn.mock.calls.length;
			const response = await readFn(packageId);
			if (packageId === "serakki-mini")
				expect(noticeFn).toHaveBeenCalledTimes(noticesBeforeRead);
			expect(response.status).toBe(200);
			expect(await response.json()).toEqual([
				expect.objectContaining({
					packageId,
				}),
			]);
		}
		expect(auditFn.mock.calls.map(([query]) => query.parameters)).toEqual([
			[
				"player-a",
				`${appOrigin}/my/game/serakki-mini/board`,
			],
			[
				"player-a",
				`${appOrigin}/my/game/serakki/board`,
			],
			[
				"player-a",
				`${appOrigin}/my/game/~%22pack%5Cu002ewith%5Cu002edot%20%2F%25%3F%23%22/board`,
			],
			[
				"player-a",
				`${appOrigin}/my/game/serakki/board`,
			],
		]);
		auditFn.mockClear();
		features.splice(features.indexOf("serapack-serakki"), 1);
		expect((await readFn("serakki")).status).toBe(403);
		fixture.state.mode = "none";
		expect((await readFn("serakki-mini")).status).toBe(401);
		fixture.state.mode = "valid";
		const forged = await fixture.invokeFn(gamesReadFn, {
			packageId: "serakki-mini",
			user: "other",
			url: "https://foreign.test/",
		});
		expect(forged.status).toBe(400);
		expect(auditFn).not.toHaveBeenCalled();
		auditFn.mockRejectedValueOnce(new Error("Private audit failure"));
		const failed = await readFn("serakki-mini");
		expect(failed.status).toBe(500);
		expect(await failed.text()).not.toContain("pack.json");
	} finally {
		vi.doUnmock("~/pack-catalog/fx/createStoragePackCatalogFx");
	}
});
