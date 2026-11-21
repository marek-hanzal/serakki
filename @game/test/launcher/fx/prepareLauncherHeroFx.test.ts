import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { Cause, Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { FixedPreferences } from "~test/support/FixedPreferences";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import { prepareLauncherHeroFx } from "~/launcher/fx/prepareLauncherHeroFx";

afterEach(() => vi.unstubAllGlobals());

const storageFn = (cause: Cause.Cause<unknown>): GameDirectoryStorage => ({
	...UnusedGameDirectoryStorage,
	listFx: Effect.die("Unexpected list"),
	readFx: () => Effect.failCause(cause),
	removeFx: () => Effect.die("Unexpected removal"),
});

it("uses the Hero fallback only for a sole typed failure and preserves a mixed startup Cause", async () => {
	const decodeFn = vi.fn(async () => undefined);
	class LoadedImage {
		complete = true;
		naturalWidth = 1;
		src = "";
		addEventListener() {}
		removeEventListener() {}
		decode = decodeFn;
	}
	vi.stubGlobal("Image", LoadedImage);
	const failure = new Error("Hero read failed");
	const prepareFx = (cause: Cause.Cause<unknown>) =>
		Effect.scoped(
			prepareLauncherHeroFx({
				fallbackUrl: "fallback.png",
			}).pipe(
				Effect.provideService(PlayerPreferences, {
					...FixedPreferences,
					readFx: Effect.succeed({
						...TestPlayerPreferences,
						lastPackageId: "game:hero",
					}),
				}),
				Effect.provideService(GameDirectoryStorage, storageFn(cause)),
			),
		);
	expect(await Effect.runPromise(prepareFx(Cause.fail(failure)))).toEqual({
		url: "fallback.png",
	});
	expect(decodeFn).toHaveBeenCalledOnce();
	const cause = Cause.combine(
		Cause.combine(Cause.fail(failure), Cause.die(new Error("Hero defect"))),
		Cause.interrupt(),
	);
	const exit = await Effect.runPromiseExit(prepareFx(cause));
	expect(Exit.isFailure(exit)).toBe(true);
	if (!Exit.isFailure(exit)) throw new Error("Mixed Hero Cause was hidden by fallback");
	// Effect.fn adds trace annotations while preserving every original reason.
	expect(exit.cause.reasons).toMatchObject(
		cause.reasons.map(({ annotations: _, ...reason }) => reason),
	);
	expect(decodeFn).toHaveBeenCalledOnce();
});
