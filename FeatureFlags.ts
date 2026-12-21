// Recoverable feature flags for the digital wellness simplification.
// Deprecated features stay in the codebase and customer data stays intact;
// flip a flag back to true if a deprecated workflow ever needs to be restored.
export const FEATURE_FLAGS = {
  childLocationTracking: false,
  childMoodProfiles: false,
} as const;
