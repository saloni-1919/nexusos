import type { backgroundJobs } from "@db/schema";

export async function executeConnectorIngestion(_job: typeof backgroundJobs.$inferSelect): Promise<never> {
  void _job;
  throw new Error("Connector ingestion is not implemented for this job");
}
