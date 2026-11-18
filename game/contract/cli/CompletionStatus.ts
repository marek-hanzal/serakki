export type CompletionShell = "bash" | "fish" | "zsh";

export type CompletionStatus =
	| {
			readonly type: "installed";
			readonly completionPath: string;
			readonly shell: CompletionShell;
	  }
	| {
			readonly type: "not-installed";
			readonly completionPath: string;
			readonly shell: CompletionShell;
	  }
	| {
			readonly type: "repairable";
			readonly message: string;
	  }
	| {
			readonly type: "conflict";
			readonly message: string;
			readonly replaceable: boolean;
	  }
	| {
			readonly type: "unavailable";
			readonly message: string;
	  };
