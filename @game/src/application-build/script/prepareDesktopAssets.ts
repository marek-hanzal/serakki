import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Effect } from "effect";
import { copyFile, cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { writeThirdPartyNoticesFx } from "../fx/writeThirdPartyNoticesFx";

Effect.gen(function* () {
	const publicRoot = resolve(".out/desktop/public");
	yield* Effect.tryPromise(async () => {
		await mkdir(publicRoot, {
			recursive: true,
		});
		await cp("resources/licenses", resolve(publicRoot, "licenses"), {
			recursive: true,
		});
		await Promise.all([
			copyFile("../.pr/brand/serakki-logo.png", resolve(publicRoot, "hero.png")),
			copyFile("../.pr/brand/serakki-mini-logo.png", resolve(publicRoot, "mini-hero.png")),
			copyFile("assets/icon-512.png", resolve(publicRoot, "icon-512.png")),
		]);
	}).pipe(Effect.uninterruptible);
	yield* writeThirdPartyNoticesFx(publicRoot);
}).pipe(NodeRuntime.runMain);
