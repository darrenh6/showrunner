import { app, registerTournaments } from "../software";
import event from "../tournament.config";

registerTournaments([event]);

export default app;
export { EventRoom, LimiterRoom } from "../software";
