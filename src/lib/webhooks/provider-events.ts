export function shouldAcknowledgeDuplicateProviderEvent(processingStatus: string): boolean {
  return processingStatus === "processed" || processingStatus === "ignored";
}
