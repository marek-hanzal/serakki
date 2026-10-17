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

const GameSaveRecoverySearchSchema = z
	.object({
		packageId: IdSchema,
	})
	.strict();

export const Route = createFileRoute("/desktop/action/recover-game-save")({
	validateSearch: GameSaveRecoverySearchSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ context, deps }) => {
		await context.rendererRuntime.runPromise(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.recoverFailedSaveFx({
							packageId: deps.packageId,
						}),
					),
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
		<ActionLoadingScreen label="Clearing failed save…" />
	)),
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => {
		const router = useRouter();
		return (
			<ActionErrorPage
				{...props}
				description="Serakki could not delete the exact verified save. No other save was changed, and automatic Game loading will not resume."
				resetFn={() => {
					void router.invalidate().catch(() => undefined);
				}}
				resetLabel="Retry cleanup"
				title="Save recovery failed"
			/>
		);
	}),
});
