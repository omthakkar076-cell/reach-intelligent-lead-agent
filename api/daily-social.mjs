import { handleSchedule } from "@vercel/schedules";
import { executeCloudDaily8amSweep } from "./index.mjs";

export const POST = handleSchedule(async (metadata) => {
  const res = await executeCloudDaily8amSweep();
  console.log("[daily-social-8am]", metadata?.executionId, res);
});
