import { Context, Layer } from "effect";
import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";

export const LocalLayer = (backend: LocalBackend) =>
	Layer.succeedContext(
		Context.make(LocalBackend, backend).pipe(
			Context.add(GameBackend, backend.games),
			Context.add(GameSaveStorage, backend.saves),
			Context.add(DiagnosticDelivery, backend.diagnosticDelivery),
		),
	);
