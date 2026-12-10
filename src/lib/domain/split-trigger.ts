export type SplitExecutionType = "automatic" | "manual" | "scheduled" | "admin_test";

export function assertExecutionTriggerAllowed(executionType: SplitExecutionType): void {
  if (executionType === "scheduled") {
    throw new Error("Scheduled split runs are disabled; confirmed salary payments trigger automatic splits.");
  }
}
