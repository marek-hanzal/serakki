import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { createUserDataCdnFx } from "~/user-data/fx/createUserDataCdnFx";

it.effect("binds CDN grants to the exact account directory", () =>
	Effect.gen(function* () {
		const cdn = yield* createUserDataCdnFx({
			origin: "https://my.example.test",
			key: "review-only-key",
		});
		const access = yield* cdn.issueAccessFx("alice");
		expect(access.prefix).toBe("/alice/studio/");
		expect(new URL(access.baseUrl).pathname.endsWith("/alice/studio/")).toBe(true);

		const sibling = yield* cdn.issueAccessFx("alice-other");
		expect(sibling.prefix).toBe("/alice-other/studio/");
		expect(sibling.baseUrl).not.toBe(access.baseUrl);
	}),
);

it.effect("rejects account identities that could widen or reinterpret a signed directory", () =>
	Effect.gen(function* () {
		const cdn = yield* createUserDataCdnFx({
			origin: "https://my.example.test",
			key: "review-only-key",
		});
		expect((yield* Effect.result(cdn.issueAccessFx("alice/bob")))._tag).toBe("Failure");
	}),
);
