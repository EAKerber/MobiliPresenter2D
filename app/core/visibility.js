(function registerVisibilityCore(global) {
  "use strict";

  function resolveVisibility(scene, state) {
    const entitiesById = new Map(scene.entities.map((entity) => [entity.id, entity]));
    const substitutionsByReplacement = new Map(
      scene.substitutionGroups.map((group) => [group.replacementEntityId, group])
    );
    const resolved = {};
    const resolving = new Set();

    function resolveEntity(entityId) {
      if (resolved[entityId]) return resolved[entityId];
      if (resolving.has(entityId)) throw new Error(`Ciclo de visibilidade detectado em ${entityId}.`);

      const entity = entitiesById.get(entityId);
      if (!entity) return { visible: false, reason: "host-missing" };
      resolving.add(entityId);

      let result;
      const substitution = substitutionsByReplacement.get(entityId);
      if (entity.serviceId) {
        const selected = (state.globalSelections?.serviceIds || []).includes(entity.serviceId);
        result = { visible: selected, reason: selected ? "visible" : "service-off" };
      } else if (substitution) {
        const primary = resolveEntity(substitution.primaryEntityId);
        result = primary.visible
          ? { visible: false, reason: "substitution-primary-visible" }
          : { visible: true, reason: "visible" };
      } else {
        const hasIntent = Object.prototype.hasOwnProperty.call(state.visibilityByEntity, entityId);
        const isVisible = hasIntent ? Boolean(state.visibilityByEntity[entityId]) : Boolean(entity.defaultVisible);
        result = isVisible
          ? { visible: true, reason: "visible" }
          : { visible: false, reason: hasIntent ? "intent-off" : "default-hidden" };
      }

      const hostIds = entity.hostIds || (entity.hostId ? [entity.hostId] : []);
      for (const hostId of hostIds) {
        const host = entitiesById.get(hostId);
        if (!host) {
          result = { visible: false, reason: "host-missing" };
          break;
        }
        if (!resolveEntity(host.id).visible) {
          result = { visible: false, reason: "host-hidden" };
          break;
        }
      }

      if (result.visible) {
        for (const requirementId of entity.requiresVisibleIds || []) {
          const requirement = entitiesById.get(requirementId);
          if (!requirement) {
            result = { visible: false, reason: "requirement-missing" };
            break;
          }
          if (!resolveEntity(requirement.id).visible) {
            result = { visible: false, reason: "requirement-hidden" };
            break;
          }
        }
      }

      if (result.visible) {
        for (const occluderId of entity.occludedByIds || []) {
          const occluder = entitiesById.get(occluderId);
          if (!occluder) {
            result = { visible: false, reason: "occluder-missing" };
            break;
          }
          if (resolveEntity(occluder.id).visible) {
            result = { visible: false, reason: "occluded" };
            break;
          }
        }
      }

      resolving.delete(entityId);
      resolved[entityId] = Object.freeze(result);
      return resolved[entityId];
    }

    scene.entities.forEach((entity) => resolveEntity(entity.id));
    return Object.freeze(resolved);
  }

  function getVisibleEntities(scene, state) {
    const visibility = resolveVisibility(scene, state);
    return scene.entities
      .filter((entity) => visibility[entity.id].visible)
      .slice()
      .sort((left, right) => left.zIndex - right.zIndex || left.id.localeCompare(right.id));
  }

  function getVisibleControllableEntities(scene, state) {
    return getVisibleEntities(scene, state).filter((entity) => entity.controllable);
  }

  global.CasaModulesVisibility = Object.freeze({
    getVisibleControllableEntities,
    getVisibleEntities,
    resolveVisibility
  });
})(typeof window === "undefined" ? globalThis : window);
