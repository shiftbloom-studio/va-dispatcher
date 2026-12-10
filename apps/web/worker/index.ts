// Worker entry for the vinext build: vinext serves every request; this file
// only adds the app's own Durable Object classes to the Worker's exports.
import handler from "vinext/server/fetch-handler";

export * from "vinext/server/fetch-handler";
export { SessionObject } from "../src/lib/auth/session-object";

export default handler;
