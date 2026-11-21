import { GameBackend } from "~/game-catalog/service/GameBackend";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { DiagnosticDelivery } from "~/diagnostics/service/DiagnosticDelivery";

export type LocalServices = GameBackend | GameSaveStorage | DiagnosticDelivery;
