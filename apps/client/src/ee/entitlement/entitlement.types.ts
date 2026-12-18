export type Tier = "free" | "standard" | "starter" | "business" | "enterprise";

export type Entitlements = {
  cloud: boolean;
  tier: Tier;
  features: string[];
};
