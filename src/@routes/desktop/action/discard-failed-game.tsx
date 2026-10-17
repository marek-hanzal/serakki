import { createClientOnlyFn } from "@tanstack/react-start";
import {
	createFileRoute,
	redirect,
	type ErrorComponentProps,
	useRouter,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

import { runActionRouteFx } from "~/@routes/desktop/action/-runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { ActionLoadingScreen } from "~/launcher/ui/ActionLoadingScreen";

const FailedGameDiscardSearchSchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();

export const Route = createFileRoute("/desktop/action/discard-failed-game")({
	validateSearch: FailedGameDiscardSearchSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ context, deps }) => {
		await context.rendererRuntime.runPromise(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) => service.discardFailedFx(deps.packageId)),
				),
			),
		);
		throw redirect({
			to: "/desktop/main-menu",
			replace: true,
		});
	},
	pendingMs: 0,
	pendingMinMs: 2_500,
	pendingComponent: createClientOnlyFn(() => (
		<ActionLoadingScreen label="Leaving failed game…" />
	)),
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => {
		const router = useRouter();
		return (
			<ActionErrorPage
				{...props}
				description="Serakki could not discard the exact failed Game bootstrap state. No save was deleted and no replacement Game was removed."
				resetFn={() => {
					void router.invalidate().catch(() => undefined);
				}}
				resetLabel="Retry exit"
				title="Game exit failed"
			/>
		);
	}),
});
