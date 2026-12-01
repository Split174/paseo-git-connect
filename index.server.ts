import type { PluginServerContext } from "@getpaseo/plugin/server";
import { list, prepare, connect } from "./server/repositories";
import { listRpc, prepareRpc, connectRpc } from "./shared/repositories";
export default function contribute(server: PluginServerContext) {
  server.handle(listRpc, list);
  server.handle(prepareRpc, prepare);
  server.handle(connectRpc, connect);
  return () => {};
}
