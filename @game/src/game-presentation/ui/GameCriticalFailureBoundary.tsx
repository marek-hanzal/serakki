import { useRouter } from "@tanstack/react-router";
import { Effect, Option } from "effect";
import { type PropsWithChildren, useSyncExternalStore } from "react";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";

/**
 * Delivers the exact mounted Game resource's first background failure to the
 * host error boundary. Once the installed Game owner is closing, native close
 * is terminal: its best-effort final save may fail, and the exit frame, not a
 * fatal page, follows.
 */
export const GameCriticalFailureBoundary = ({
	children,
	resource,
}: PropsWithChildren<{
	readonly resource: Pick<
		InstalledGameEngineResource,
		"subscribeCriticalFailureFn" | "getCriticalFailureFn"
	>;
}>) => {
	const { rendererRuntime } = useRouter().options.context;
	const failure = useSyncExternalStore(
		resource.subscribeCriticalFailureFn,
		resource.getCriticalFailureFn,
		resource.getCriticalFailureFn,
	);
	if (failure === null) return children;
	const closing = rendererRuntime.runSync(
		Effect.serviceOption(GameEngineResourceFx).pipe(
			Effect.flatMap(
				Option.match({
					onNone: () => Effect.succeed(false),
					onSome: (owner) => owner.closingFx,
				}),
			),
		),
	);
	if (!closing) throw failure;
	return children;
};
