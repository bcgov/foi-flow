export const queueFlags = {
  queueOipc: "OIPC Review",
  queuePhased: "Phased Release",
  queueRestricted: "Restricted"
};

export const activeFlags = value =>
  Object.keys(queueFlags).filter(key => typeof value?.[key] === "boolean");

export const pickFlags = value =>
  Object.fromEntries(activeFlags(value).map(key => [key, value[key]]));

export const queueColumnParams = selection => ({
  ...(selection?.states?.length ? { queueStates: selection.states } : {}),
  ...(selection?.types?.length ? { queueTypes: selection.types } : {}),
  ...Object.fromEntries(activeFlags(selection).map(key => [key, String(selection[key])]))
});
