import { type GameDiagnosticTextSection } from "~cli/game-incident/type/GameDiagnosticTextSection";
export type GameDiagnosticSessionTextSection = Exclude<GameDiagnosticTextSection, "runtime">;
