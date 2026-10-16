// Terraform's Node entrypoint loads repository source; it owns no deployment policy.
import { register } from "tsx/esm/api";

register();
await import("../src/web-deployment/script/build.ts");
