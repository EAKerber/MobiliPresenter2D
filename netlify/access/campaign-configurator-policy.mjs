import { canUseConfigurator } from "./identity-policy.mjs";

// Generic temporary grants contain no campaign or collection scope. Only
// authenticated internal users or a separately verified seller may enter.
export function canUseCampaignConfigurator({ user, canNegotiate = false } = {}) {
  return Boolean(canUseConfigurator({ user }) || (user?.id && canNegotiate === true));
}
