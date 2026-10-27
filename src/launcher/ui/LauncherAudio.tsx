import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useMatch, useMatches } from "@tanstack/react-router";
import { Cause, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useEffect } from "react";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { PackageAudio } from "~/game-audio/service/PackageAudio";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";

const selectAudioAtom = RendererCommandRuntime.fn(
	({ surface, packageId }: { readonly surface: string; readonly packageId: string | null }) =>
		Effect.gen(function* () {
			if (surface === "game" || surface === "action") return;
			const playback = yield* PackageAudio;
			if (surface === "studio") return yield* playback.selectFx(null);
			const installed = yield* GameEngineResourceFx;
			// Settings can borrow an active Game; accepted finalization must settle before selection.
			if ((yield* installed.admitCurrentFx) !== null) return;
			yield* playback.selectFx(packageId);
		}).pipe(
			Effect.catchCause((cause) =>
				Cause.hasInterruptsOnly(cause)
					? Effect.void
					: Effect.logWarning("Launcher music is unavailable; startup continues.", cause),
			),
		),
);

/** Native launcher routing selects audio without acquiring a gameplay session or save writer. */
export const LauncherAudio = () => {
	const selectFn = useAtomSet(selectAudioAtom);
	const startup = useAtomValue(LauncherStartupAtom);
	const defaultPackageId = AsyncResult.isSuccess(startup)
		? startup.value.defaultPackageId
		: undefined;
	const packageId = useMatch({
		from: "/desktop/enter-game/$packageId",
		shouldThrow: false,
		select: (match) => match.params.packageId,
	});
	const surface = useMatches({
		select: (matches) => {
			if (matches.some(({ routeId }) => routeId.startsWith("/desktop/studio/")))
				return "studio";
			if (matches.some(({ routeId }) => routeId.startsWith("/desktop/game/"))) return "game";
			if (matches.some(({ routeId }) => routeId.startsWith("/desktop/action/")))
				return "action";
			return "launcher";
		},
	});
	useEffect(() => {
		if (defaultPackageId === undefined) return;
		selectFn({
			surface,
			packageId: packageId ?? defaultPackageId,
		});
	}, [
		selectFn,
		surface,
		packageId,
		defaultPackageId,
	]);
	return null;
};
