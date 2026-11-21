import { GameBackend } from "~/game-catalog/service/GameBackend";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";

export type LocalServices = LocalBackend | GameBackend | GameSaveStorage | DiagnosticDelivery;
