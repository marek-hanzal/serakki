import { type GameDiagnosticTextSection } from "~/game-incident/type/GameDiagnosticTextSection";
export type GameDiagnosticSessionTextSection = Exclude<GameDiagnosticTextSection, "runtime">;
