export type CliState<Status> =
	| {
			readonly kind: "uninitialized" | "loading";
	  }
	| {
			readonly kind: "ready";
			readonly status: Status;
	  }
	| {
			readonly kind: "pending";
			readonly status: Status;
	  }
	| {
			readonly kind: "error";
			readonly message: string;
			readonly status?: Status;
	  };
