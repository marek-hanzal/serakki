import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { type ApplicationServices } from "~/application-backend/type/ApplicationServices";
import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { StudioMcpBackend } from "~/authoring-mcp/service/StudioMcpBackend";
export type LocalServices = ApplicationServices | LocalBackend | ProjectBackend | StudioMcpBackend;
