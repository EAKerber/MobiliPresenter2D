const axes = ["depth", "width", "height"];
const validMm = value => Number.isInteger(value) && value >= 1 && value <= 5000;

// Choose a free target when creating or changing an action. Existing rules
// remain untouched, and the normal publication validator remains authoritative.
export function draftEventAction(rule, action, events, modules, targetIds) {
  if (!["set-enabled", "set-dimension", "set-depth"].includes(action)) return null;
  const others = events.filter(item => item.id !== rule.id);
  const common = { id: rule.id, triggerId: rule.triggerId, when: rule.when, action };
  if (action === "set-enabled") {
    const candidates = [...new Set([rule.targetId, "module-07", ...targetIds])];
    const targetId = candidates.find(id => targetIds.includes(id) && id !== rule.triggerId &&
      !others.some(item => item.action === "set-enabled" && item.targetId === id));
    return targetId ? { ...common, targetId, enabled: typeof rule.enabled === "boolean" ? rule.enabled : false } : null;
  }
  const candidates = action === "set-depth" ? ["module-07"] :
    [...new Set([rule.targetId, "module-07", ...modules.map(item => item.entityId)])];
  const preferredAxes = action === "set-depth" ? ["depth"] : [...new Set([rule.dimension, ...axes])].filter(axis => axes.includes(axis));
  for (const targetId of candidates) {
    const module = modules.find(item => item.entityId === targetId);
    if (!module) continue;
    for (const dimension of preferredAxes) {
      if (!validMm(module.dimensions?.nominalMm?.[dimension])) continue;
      if (others.some(item => item.targetId === targetId && (
        item.action === "set-depth" ? dimension === "depth" :
          item.action === "set-dimension" && item.dimension === dimension))) continue;
      const priorAxis = rule.action === "set-depth" ? "depth" : rule.dimension;
      const prior = rule.targetId === targetId && priorAxis === dimension ? rule.valueMm : null;
      const valueMm = action === "set-depth"
        ? (Number.isInteger(prior) && prior >= 300 && prior <= 700 ? prior : 400)
        : validMm(prior) ? prior : module.dimensions.nominalMm[dimension];
      return action === "set-depth" ? { ...common, targetId, valueMm }
        : { ...common, targetId, dimension, valueMm };
    }
  }
  return null;
}
