type SettingsCommandAction =
	| "graphics"
	| "simple-mode"
	| "cheat-tools"
	| "window-mode"
	| "game-language"
	| "tutorial"
	| "exit";

export type SettingsCommandState =
	| {
			readonly kind: "idle";
	  }
	| {
			readonly kind: "pending";
			readonly action: SettingsCommandAction;
	  }
	| {
			readonly kind: "navigation-error";
			readonly error: unknown;
	  }
	| {
			readonly kind: "save-error";
			readonly label:
				| "Graphics"
				| "Simple mode"
				| "Cheat tools"
				| "Window"
				| "Language"
				| "Tutorial";
			readonly error: unknown;
	  }
	| {
			readonly kind: "saved";
			readonly label: "Window" | "Language" | "Tutorial";
	  };
