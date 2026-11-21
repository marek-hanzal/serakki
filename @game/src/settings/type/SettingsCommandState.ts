import type { SettingsCommand } from "~/settings/type/SettingsCommand";

export type SettingsCommandState =
	| {
			readonly kind: "idle";
	  }
	| {
			readonly kind: "pending";
			readonly action: SettingsCommand["action"];
	  }
	| {
			readonly kind: "navigation-error";
			readonly error: unknown;
	  }
	| {
			readonly kind: "save-error";
			readonly label: string;
			readonly error: unknown;
	  }
	| {
			readonly kind: "saved";
			readonly label: string;
	  };
