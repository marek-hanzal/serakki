export type InstallationStatus =
	| {
			readonly type: "installed";
			readonly commandPath: string;
	  }
	| {
			readonly type: "not-installed";
			readonly commandPath: string;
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
