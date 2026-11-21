import { Context, Layer } from "effect";
import type { GameLocalBackend } from "~/server/service/GameLocalBackend";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { DiagnosticDelivery } from "~/diagnostics/service/DiagnosticDelivery";

export const LocalLayer = (backend: GameLocalBackend) =>
	Layer.succeedContext(
		Context.make(GameBackend, backend.games).pipe(
			Context.add(GameSaveStorage, backend.saves),
			Context.add(DiagnosticDelivery, backend.diagnosticDelivery),
		),
	);
