// default entry: serves the sample event. real events use an instance (docs/instances.md)
import sample from "@showrunner/example-sample-event";
import { app, registerTournaments } from "./app";

registerTournaments([sample]);

export default app;
export { EventRoom, LimiterRoom } from "./app";
