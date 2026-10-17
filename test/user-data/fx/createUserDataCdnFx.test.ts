import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { createUserDataCdnFx } from "~/user-data/fx/createUserDataCdnFx";

it.effect("signs one exact account directory with bounded expiry and relative-file access", () =>
	Effect.gen(function* () {
		const cdn = yield* createUserDataCdnFx({
			origin: "https://my.example.test",
			key: "review-only-key",
		});
		const access = yield* cdn.issueAccessFx("alice");
		expect(access).toEqual({
			prefix: "/alice/",
			expiresAt: 3600,
			baseUrl:
				"https://my.example.test/bcdn_token=HS256-Ua66eGp8pJjcYgfm259crQ2asGuyr12V1PThh-zUueE&token_path=%2Falice%2F&expires=3600/alice/",
		});
		expect(new URL("game/saves/package/current.serasave", access.baseUrl).href).toBe(
			`${access.baseUrl}game/saves/package/current.serasave`,
		);
		const sibling = yield* cdn.issueAccessFx("alice-other");
		expect(sibling.prefix).toBe("/alice-other/");
		expect(sibling.baseUrl).not.toContain("Ua66eGp8pJjcYgfm259crQ2asGuyr12V1PThh-zUueE");
		yield* TestClock.adjust(1000);
		const renewed = yield* cdn.issueAccessFx("alice");
		expect(renewed.expiresAt).toBe(3601);
		expect(renewed.baseUrl).not.toBe(access.baseUrl);
	}),
);

it.effect("rejects account identities that could widen or reinterpret a signed directory", () =>
	Effect.gen(function* () {
		const cdn = yield* createUserDataCdnFx({
			origin: "https://my.example.test",
			key: "review-only-key",
		});
		for (const userId of [
			"",
			"..",
			"alice/bob",
			"alice\\bob",
			"%2Fbob",
			"alice?x",
			"alice#x",
			"alice\n",
			"\ud800",
		])
			expect((yield* Effect.result(cdn.issueAccessFx(userId)))._tag).toBe("Failure");
	}),
);

it.effect("keeps unconfigured composition available while refusing unsafe CDN configuration", () =>
	Effect.gen(function* () {
		for (const origin of [
			undefined,
			"https://my.example.test/other-user/",
			"https://key@my.example.test",
			"https://my.example.test/?scope=/",
			"http://my.example.test",
		]) {
			const cdn = yield* createUserDataCdnFx({
				origin,
				key: "review-only-key",
			});
			expect((yield* Effect.result(cdn.issueAccessFx("alice")))._tag).toBe("Failure");
		}
	}),
);
