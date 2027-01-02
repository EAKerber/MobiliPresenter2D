// Project only rules that can affect the authorized workspace. A rule whose
// target is visible but whose inputs are outside the workspace cannot be
// evaluated safely by the client. Reject the workspace in that case.
export function projectWorkspaceRules({ objects, services, lightingAvailable, lightingIds, dependencies, events }) {
  const allowed = new Set([...Object.keys(objects), ...services.map(item => item.id),
    ...(Array.isArray(lightingIds) ? lightingIds : lightingAvailable ? ["lighting-08"] : [])]);
  if (!Array.isArray(dependencies) || !Array.isArray(events)) return null;
  const projectedDependencies = [], projectedEvents = [];
  for (const rule of dependencies) {
    if (!rule || !allowed.has(rule.dependentId)) continue;
    if (!Array.isArray(rule.requires) || rule.requires.some(id => !allowed.has(id))) return null;
    projectedDependencies.push({ id: rule.id, dependentId: rule.dependentId, requires: [...rule.requires] });
  }
  for (const rule of events) {
    if (!rule || !allowed.has(rule.targetId)) continue;
    if (!allowed.has(rule.triggerId)) return null;
    const common = { id: rule.id, triggerId: rule.triggerId, when: rule.when, action: rule.action, targetId: rule.targetId };
    if (rule.action === "set-enabled") projectedEvents.push({ ...common, enabled: rule.enabled });
    else if (rule.action === "set-dimension") projectedEvents.push({ ...common, dimension: rule.dimension, valueMm: rule.valueMm });
    else if (rule.action === "set-depth") projectedEvents.push({ ...common, valueMm: rule.valueMm });
    else return null;
  }
  return { dependencies: projectedDependencies, events: projectedEvents };
}
