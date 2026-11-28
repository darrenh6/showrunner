// only file that knows where the software lives. keep it in step with the paths in package.json if you move this folder
export * from "../../packages/core/src/index";
export { app, EventRoom, LimiterRoom, registerTournaments } from "../../apps/worker/src/app";
