import { Cause, Effect, Exit, Option } from "effect";
import { expect, it, vi } from "vitest";
import { createElectronLastPlayedPackageFx } from "~/installed-game/fx/createElectronLastPlayedPackageFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { readLastPackageIdFx } from "~/installed-game/fx/readLastPackageIdFx";
import { writeLastPackageIdFx } from "~/installed-game/fx/writeLastPackageIdFx";
import { LastPackageIdError } from "~/installed-game/error/LastPackageIdError";

it("validates an injected native last-package response and preserves read/write transport errors", async () => {
	const writeFailure = new Error("preference unavailable");
	const readFn = vi.fn(() => Promise.resolve(" "));
	const readApiFn = vi.fn(() => ({
		readLastPackageIdFn: readFn,
		writeLastPackageIdFn: () => Promise.reject(writeFailure),
	}));
	const preference = Effect.runSync(createElectronLastPlayedPackageFx(readApiFn));
	expect(readApiFn).not.toHaveBeenCalled();
	const readExit = await Effect.runPromiseExit(
		readLastPackageIdFx().pipe(Effect.provideService(LastPlayedPackage, preference)),
	);
	if (Exit.isSuccess(readExit)) throw new Error("Expected invalid native package response");
	const readFailure = Cause.findErrorOption(readExit.cause);
	if (Option.isNone(readFailure)) throw new Error("Expected typed read rejection");
	expect(readFailure.value).toBeInstanceOf(LastPackageIdError);
	expect(readFailure.value).toMatchObject({
		operation: "read",
	});
	const writeExit = await Effect.runPromiseExit(
		writeLastPackageIdFx("package:selected").pipe(
			Effect.provideService(LastPlayedPackage, preference),
		),
	);
	if (Exit.isSuccess(writeExit)) throw new Error("Expected failed native preference write");
	const writeError = Cause.findErrorOption(writeExit.cause);
	if (Option.isNone(writeError)) throw new Error("Expected typed write rejection");
	expect(writeError.value).toMatchObject({
		operation: "write",
		cause: writeFailure,
	});
});
