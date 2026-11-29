import { chroniclesMapContentPosition, chroniclesMapForState, chroniclesMapTransitionState } from './chroniclesMapCatalog.js';
import { chroniclesLearnSpell, chroniclesRestoreSpellPoints } from './chroniclesMagic.js';

const CARDINAL_DIRECTIONS = Object.freeze([
  Object.freeze({ key: 'north', dx: 0, dy: -1 }),
  Object.freeze({ key: 'east', dx: 1, dy: 0 }),
  Object.freeze({ key: 'south', dx: 0, dy: 1 }),
  Object.freeze({ key: 'west', dx: -1, dy: 0 }),
]);

const CONTENT_GROUPS = Object.freeze(['triggers', 'interactables', 'treasures', 'traps', 'exits']);

// Spanish contracts "a el" → "al" and "de el" → "del": names like
// "el Canciller Varren" need it whenever they follow those prepositions.
export function chroniclesToName(name) {
  const text = String(name || '');
  return text.startsWith('el ') ? `al ${text.slice(3)}` : `a ${text}`;
}

function inventoryFor(state) {
  return state?.inventory && typeof state.inventory === 'object' ? state.inventory : {};
}

function questsFor(state) {
  return state?.quests && typeof state.quests === 'object' ? state.quests : {};
}

function positiveQuantity(value, fallback = 1) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : fallback;
}

// Saved inventory counts may be malformed. A boolean, array or fractional
// value is not proof that the party owns a real key to a dungeon gate.
// Preserve whole numeric strings from legacy checkpoints.
function itemQuantityForRequirement(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return 0;
  if (typeof value === 'string' && !value.trim()) return 0;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0;
}

// Party currency uses the existing CAS-persisted expedition inventory until
// the dedicated gold wallet schema is introduced. Never infer gold from XP.
export const CHRONICLES_GOLD_ITEM_ID = 'crown-gold';

export function chroniclesGoldBalance(state) {
  const quantity = inventoryFor(state)[CHRONICLES_GOLD_ITEM_ID]?.quantity;
  return Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 9999 ? quantity : 0;
}

export function chroniclesInventoryEntries(state) {
  return Object.values(inventoryFor(state))
    .filter((item) => item && positiveQuantity(item.quantity, 0) > 0)
    .sort((left, right) => String(left.name || left.id).localeCompare(String(right.name || right.id)));
}

export function chroniclesQuestEntries(state, status = null) {
  return Object.values(questsFor(state))
    .filter((quest) => quest && (!status || quest.status === status))
    .sort((left, right) => Number(left.order || 0) - Number(right.order || 0));
}

export function chroniclesActiveQuest(state) {
  return chroniclesQuestEntries(state, 'active')[0] || null;
}

// One read-only choice for the exploration objective, authored travel hint
// and the journal's initial page. Explicit tracking wins; otherwise prefer
// quest content on the actual map before chronological acceptance order.
export function chroniclesPreferredObjectiveQuest(state, map = chroniclesMapForState(state)) {
  const active = chroniclesQuestEntries(state, 'active').filter(quest => quest.objective);
  const localQuestIds = new Set((map?.interactables || []).flatMap(entry =>
    (entry.when || []).map(rule => rule?.questId).filter(Boolean)));
  const tracked = active.find(quest => quest.id === state?.trackedQuestId);
  if (tracked) return tracked;
  const local = active.find(quest => localQuestIds.has(quest.id));
  if (local) return local;

  // Some local objectives are fulfilled by a treasure or a mechanism whose
  // gate is an item/flag rather than a quest ID. Consider only currently
  // available advancing/completing actions, not unrelated introductions or
  // hidden/locked content. This is a read-only preference, never a route hint.
  const actionableQuestIds = new Set();
  for (const entry of chroniclesContentEntries(map)) {
    if (!chroniclesContentVisible(state, entry)
      || !chroniclesRequirementsMet(state, entry.requirements)) continue;
    for (const effect of entry.action?.effects || []) {
      const effects = effect.type === 'claim-reward'
        ? (chroniclesRequirementsMet(state, effect.requirements) ? effect.effects || [] : [])
        : [effect];
      for (const part of effects) {
        if (part.type === 'advance-quest' || part.type === 'complete-quest') {
          actionableQuestIds.add(part.questId);
        }
      }
    }
  }
  return active.find(quest => actionableQuestIds.has(quest.id)) || active[0] || null;
}

// Numeric gates must never treat missing HP (null/undefined) or malformed
// legacy values as zero: that would unlock a dungeon exit before its guardian
// is defeated. Preserve finite numeric strings from older saved campaigns.
function finiteRequirementNumber(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

export function chroniclesRequirementMet(state, requirement) {
  if (!requirement || typeof requirement !== 'object') return true;
  if (requirement.itemId) {
    const quantity = itemQuantityForRequirement(inventoryFor(state)[requirement.itemId]?.quantity);
    return quantity >= positiveQuantity(requirement.quantity, 1);
  }
  if (requirement.questId) {
    const quest = questsFor(state)[requirement.questId];
    const expected = requirement.questStatus || 'active';
    return quest?.status === expected;
  }
  const value = state?.[requirement.key];
  if (Object.prototype.hasOwnProperty.call(requirement, 'equals')) return value === requirement.equals;
  if (Object.prototype.hasOwnProperty.call(requirement, 'lte')) {
    const actual = finiteRequirementNumber(value);
    const limit = finiteRequirementNumber(requirement.lte);
    return actual !== null && limit !== null && actual <= limit;
  }
  if (Object.prototype.hasOwnProperty.call(requirement, 'gte')) {
    const actual = finiteRequirementNumber(value);
    const limit = finiteRequirementNumber(requirement.gte);
    return actual !== null && limit !== null && actual >= limit;
  }
  if (requirement.truthy === true) return Boolean(value);
  if (requirement.falsy === true) return !value;
  return true;
}

export function chroniclesRequirementsMet(state, requirements) {
  return (requirements || []).every((requirement) => chroniclesRequirementMet(state, requirement));
}

export function chroniclesRequirementFailure(state, requirements) {
  return (requirements || []).find((requirement) => !chroniclesRequirementMet(state, requirement)) || null;
}

export function chroniclesContentEntries(map) {
  return CONTENT_GROUPS.flatMap((group) => map?.[group] || []);
}

export function chroniclesContentVisible(state, entry) {
  if (!state) return true;
  return chroniclesRequirementsMet(state, entry?.when);
}

function onCurrentCell(state, entry, tileAt) {
  if (entry?.tile) return tileAt(state.x, state.y) === entry.tile;
  if (Number.isFinite(entry?.x) && Number.isFinite(entry?.y)) return state.x === entry.x && state.y === entry.y;
  return false;
}

function adjacentExit(state, entry, tileAt) {
  // The new authored world describes gates with coordinates, not magic grid
  // markers. A party may use them from the same tile or one cardinal tile
  // away, but never through a solid obstacle or from a diagonal.
  if (Number.isInteger(entry?.x) && Number.isInteger(entry?.y) && !entry.tile) {
    if (tileAt(entry.x, entry.y) === '#') return null;
    const distance = Math.abs(state.x - entry.x) + Math.abs(state.y - entry.y);
    if (distance > 1) return null;
    const facing = CARDINAL_DIRECTIONS.find((direction) => (
      state.x + direction.dx === entry.x && state.y + direction.dy === entry.y
    ));
    return { x: entry.x, y: entry.y, direction: facing?.key || null };
  }
  return CARDINAL_DIRECTIONS
    .map((direction) => ({
      x: state.x + direction.dx,
      y: state.y + direction.dy,
      direction: direction.key,
    }))
    .find((position) => tileAt(position.x, position.y) === entry.tile) || null;
}

function interactionFromEntry(state, entry, tileAt) {
  if (!chroniclesContentVisible(state, entry)) return null;
  if (entry.kind === 'exit') {
    const position = adjacentExit(state, entry, tileAt);
    if (!position) return null;
    const unlocked = chroniclesRequirementsMet(state, entry.requirements);
    return {
      id: entry.id,
      kind: entry.kind,
      label: unlocked ? entry.openLabel : entry.lockedLabel,
      locked: !unlocked,
      requiresReturn: entry.requiresReturn === true,
      ...position,
    };
  }
  if (!onCurrentCell(state, entry, tileAt)) return null;
  const locked = !chroniclesRequirementsMet(state, entry.requirements);
  return {
    id: entry.id,
    kind: entry.kind,
    label: locked ? (entry.lockedLabel || entry.label) : entry.label,
    locked,
    x: entry.x ?? state.x,
    y: entry.y ?? state.y,
  };
}

export function chroniclesContentInteractions(state, map, tileAt) {
  return chroniclesContentEntries(map)
    .map((entry) => interactionFromEntry(state, entry, tileAt))
    .filter(Boolean);
}

export function chroniclesContentDefinition(map, id) {
  if (!id) return null;
  return chroniclesContentEntries(map).find((entry) => entry.id === id) || null;
}

export function chroniclesContentLockedMessage(state, definition, fallback = '') {
  const failure = chroniclesRequirementFailure(state, definition?.requirements);
  return failure?.message || fallback;
}

function grantItem(state, effect) {
  if (!effect.itemId) return state;
  const inventory = inventoryFor(state);
  const current = inventory[effect.itemId] || {};
  const quantity = positiveQuantity(current.quantity, 0) + positiveQuantity(effect.quantity, 1);
  return {
    ...state,
    inventory: {
      ...inventory,
      [effect.itemId]: {
        id: effect.itemId,
        name: effect.name || current.name || effect.itemId,
        description: effect.description || current.description || '',
        quantity,
      },
    },
  };
}

function consumeItem(state, effect) {
  if (!effect.itemId) return state;
  const inventory = inventoryFor(state);
  const current = inventory[effect.itemId];
  if (!current) return state;
  const quantity = Math.max(0, positiveQuantity(current.quantity, 0) - positiveQuantity(effect.quantity, 1));
  const nextInventory = { ...inventory };
  if (quantity > 0) nextInventory[effect.itemId] = { ...current, quantity };
  else delete nextInventory[effect.itemId];
  return { ...state, inventory: nextInventory };
}

// A trade is one indivisible exchange, not two loosely chained effects.
// The currency can be any ordinary inventory item (coins, tokens or quest
// vouchers), so it round-trips through existing versioned checkpoints.
function exchangeItem(state, effect) {
  const costId = effect.costItemId;
  const rewardId = effect.itemId;
  const price = Number(effect.costQuantity ?? 1);
  const quantity = Number(effect.quantity ?? 1);
  if (typeof costId !== 'string' || !costId || typeof rewardId !== 'string' || !rewardId
    || costId === rewardId || !Number.isSafeInteger(price) || price < 1
    || !Number.isSafeInteger(quantity) || quantity < 1) return state;

  const inventory = inventoryFor(state);
  const balance = positiveQuantity(inventory[costId]?.quantity, 0);
  const rewardBalance = positiveQuantity(inventory[rewardId]?.quantity, 0);
  if (balance < price || rewardBalance + quantity > 9999) return state;

  return grantItem(
    consumeItem(state, { itemId: costId, quantity: price }),
    { ...effect, quantity },
  );
}

// Gold is a real expendable expedition resource, not an unbounded or
// locally duplicated counter. The existing checkpoint inventory caps 9999.
function grantGold(state, effect) {
  const amount = effect.amount;
  if (!Number.isSafeInteger(amount) || amount <= 0
    || chroniclesGoldBalance(state) + amount > 9999) return state;
  return grantItem(state, {
    itemId: CHRONICLES_GOLD_ITEM_ID,
    name: 'Monedas de oro',
    description: 'Moneda del reino, aceptada por los comerciantes.',
    quantity: amount,
  });
}

const REWARD_EFFECT_TYPES = new Set([
  'grant-gold', 'grant-item', 'consume-item', 'start-quest',
  'advance-quest', 'complete-quest', 'set', 'award-xp', 'teach-spell',
]);

// Quest XP, MM3 style: every living hero earns it. The content runtime only
// records the award; the shared progression grants it once per run and hero.
function awardXp(state, effect) {
  const awardId = typeof effect.awardId === 'string' ? effect.awardId.trim() : '';
  const amount = effect.amount;
  if (!awardId || awardId.length > 128 || !Number.isSafeInteger(amount) || amount < 1 || amount > 1000) return state;
  const awards = Array.isArray(state.xpAwards) ? state.xpAwards : [];
  if (awards.some((award) => award.id === awardId) || awards.length >= 256) return state;
  return { ...state, xpAwards: [...awards, { id: awardId, amount }] };
}

// The reward receipt is written *in the same checkpoint* as the loot and
// updated quest. Replaying an action, loading after F5 or retrying CAS
// cannot claim it again. No arbitrary transitions/recursive rewards.
function claimReward(state, effect, adapters) {
  const rewardId = effect.rewardId;
  if (typeof rewardId !== 'string' || !rewardId.trim() || rewardId.length > 128) return state;
  const receipts = Array.isArray(state.claimedRewards) ? state.claimedRewards : [];
  if (receipts.includes(rewardId) || receipts.length >= 512) return state;
  if (!chroniclesRequirementsMet(state, effect.requirements)) return state;
  const effects = effect.effects;
  if (!Array.isArray(effects) || effects.length < 1 || effects.length > 12
    || !effects.every((part) => part && REWARD_EFFECT_TYPES.has(part.type))) return state;

  // Preflight all inventory debit/credit effects so an invalid payment,
  // missing quest token or gold cap cannot partially complete the reward.
  let simulated = state;
  for (const part of effects) {
    if (part.type === 'consume-item') {
      const count = part.quantity ?? 1;
      if (!Number.isSafeInteger(count) || count < 1
        || positiveQuantity(inventoryFor(simulated)[part.itemId]?.quantity, 0) < count) return state;
    }
    if (part.type === 'grant-gold') {
      if (!Number.isSafeInteger(part.amount) || part.amount < 1
        || chroniclesGoldBalance(simulated) + part.amount > 9999) return state;
    }
    if (part.type === 'grant-item') {
      const count = part.quantity ?? 1;
      if (!part.itemId || !Number.isSafeInteger(count) || count < 1
        || positiveQuantity(inventoryFor(simulated)[part.itemId]?.quantity, 0) + count > 9999) return state;
    }
    simulated = chroniclesApplyContentEffects(simulated, [part], adapters);
  }
  return { ...simulated, claimedRewards: [...receipts, rewardId] };
}

function updateQuest(state, effect, status) {
  if (!effect.questId) return state;
  const quests = questsFor(state);
  const current = quests[effect.questId] || {};
  // A clue may be read after its objective has already advanced. Starting
  // the same quest again must not reset the player's recorded progress.
  if (effect.type === 'start-quest' && current.status === 'active') return state;
  if (current.status === 'completed' && status !== 'completed') return state;
  return {
    ...state,
    quests: {
      ...quests,
      [effect.questId]: {
        id: effect.questId,
        title: effect.title || current.title || effect.questId,
        description: effect.description || current.description || '',
        objective: effect.objective || current.objective || '',
        order: Number.isFinite(Number(effect.order)) ? Number(effect.order) : Number(current.order || 0),
        status,
      },
    },
  };
}

// MM Luck: under MM rules each hero rolls a save against traps; a success
// halves the damage. Deterministic per state so F5 cannot reroll it.
function trapSaveRoll(state, memberId) {
  const text = [state?.runSeed ?? '', state?.mapId ?? '', state?.turns ?? 0, 'trap', memberId].join('|');
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 1 + ((hash >>> 0) % 20);
}

function trapDamageFor(state, member, amount) {
  if (state?.combatRules !== 'mm3' || amount <= 0) return amount;
  const saved = trapSaveRoll(state, member.id) + Number(member.mm3?.bonuses?.luck || 0) >= 14;
  return saved ? Math.floor(amount / 2) : amount;
}

function damageParty(state, effect) {
  const amount = Math.max(0, Number(effect.amount || 0));
  const party = Array.isArray(state.party)
    ? state.party.map((member) => member.hp > 0
      ? { ...member, hp: Math.max(0, member.hp - trapDamageFor(state, member, amount)) }
      : member)
    : state.party;
  const defeated = Array.isArray(party) && party.length > 0 && party.every((member) => member.hp <= 0);
  return {
    ...state,
    party,
    ...(defeated ? { phase: 'defeated' } : {}),
  };
}

// A reciprocal entrance belongs to the destination, not its generic spawn
// or the direction the party happened to face when confirming travel.
// Perimeter gateways use the same north/east/south/west priority as the
// exterior art; dungeon wall doors use the first actual wall in that order.
export function chroniclesArrivalDirection(map, entry, point) {
  const { x, y } = point;
  const grid = map.grid;
  const width = grid[0]?.length || 0;
  const height = grid.length;
  const blocked = ({ dx, dy }) => grid[y + dy]?.[x + dx] === '#';
  const walls = CARDINAL_DIRECTIONS.map((side, index) => ({ ...side, index }));
  const preferred = walls.find(side => side.key === entry.wallSide && blocked(side));
  const perimeter = walls.find(side => blocked(side) && (
    (side.key === 'north' && y === 1)
    || (side.key === 'east' && x === width - 2)
    || (side.key === 'south' && y === height - 2)
    || (side.key === 'west' && x === 1)
  ));
  // A floor hatch (e.g. Swordhaven's sewer grate) has no horizontal door.
  // Preserve its authored default rather than invent a wall-facing portal.
  const dungeonWall = (!map.regionKind || map.regionKind === 'dungeon')
    ? walls.find(blocked) : null;
  const door = preferred || perimeter || dungeonWall;
  return door ? (door.index + 2) % 4 : map.partyStart.direction;
}

export function chroniclesApplyContentEffects(state, effects, adapters = {}) {
  return (effects || []).reduce((next, effect) => {
    if (effect.type === 'set' && effect.key) return { ...next, [effect.key]: effect.value };
    if (effect.type === 'transition-map' && effect.mapId) {
      const arrived = chroniclesMapTransitionState(next, effect.mapId);
      if (!effect.entryExitId) return arrived;
      const destination = chroniclesMapForState(arrived);
      const entry = destination.exits.find((candidate) => candidate.id === effect.entryExitId);
      const point = chroniclesMapContentPosition(destination, entry);
      if (!point) {
        throw new Error(`Chronicles transition to ${destination.id} has missing entry exit ${effect.entryExitId}`);
      }
      return { ...arrived, x: point.x, y: point.y,
        direction: chroniclesArrivalDirection(destination, entry, point) };
    }
    if (effect.type === 'grant-item') return grantItem(next, effect);
    if (effect.type === 'consume-item') return consumeItem(next, effect);
    if (effect.type === 'exchange-item') return exchangeItem(next, effect);
    if (effect.type === 'grant-gold') return grantGold(next, effect);
    if (effect.type === 'claim-reward') return claimReward(next, effect, adapters);
    if (effect.type === 'award-xp') return awardXp(next, effect);
    if (effect.type === 'start-quest') return updateQuest(next, effect, 'active');
    if (effect.type === 'advance-quest') return updateQuest(next, effect, 'active');
    if (effect.type === 'complete-quest') return updateQuest(next, effect, 'completed');
    if (effect.type === 'heal-party') {
      const amount = Math.max(0, Number(effect.amount || 0));
      return {
        ...next,
        party: Array.isArray(next.party)
          ? next.party.map((member) => member.hp > 0
            ? { ...member, hp: Math.min(member.maxHp, member.hp + amount) }
            : member)
          : next.party,
      };
    }
    // Temples raise the fallen: back on their feet with the given HP (1 by
    // default); a heal-party after it then tends them like everyone else.
    if (effect.type === 'revive-party') {
      const hp = Math.max(1, Number(effect.hp || 1));
      return {
        ...next,
        party: Array.isArray(next.party)
          ? next.party.map((member) => (member.hp > 0 ? member : { ...member, hp: Math.min(member.maxHp, hp) }))
          : next.party,
      };
    }
    if (effect.type === 'damage-party') return damageParty(next, effect);
    if (effect.type === 'restore-spell-points') return chroniclesRestoreSpellPoints(next);
    // A quest reward that copies a spell into the book of every hero whose
    // school teaches it (and who does not know it yet).
    if (effect.type === 'teach-spell' && typeof effect.spellId === 'string') {
      return (next.party || []).reduce((taught, member) => chroniclesLearnSpell(taught, member.id, effect.spellId), next);
    }
    if (effect.type === 'refill-class-abilities' && typeof adapters.refillClassAbilities === 'function') {
      return adapters.refillClassAbilities(next);
    }
    if (typeof adapters.onUnknownEffect === 'function') return adapters.onUnknownEffect(next, effect);
    return next;
  }, state);
}

export function chroniclesApplyContentAction(state, action, adapters = {}) {
  if (!action) return state;
  let next = state;
  for (const effect of action.effects || []) {
    const applied = chroniclesApplyContentEffects(next, [effect], adapters);
    // A quest hand-in can include healing or other companion effects outside
    // its atomic reward receipt. If the claim fails, none of the action's
    // state changes or authored success journal may survive.
    if (effect.type === 'claim-reward' && applied === next) {
      return { ...state, message: 'No se ha podido entregar el encargo. Comprueba los requisitos y el espacio disponible para la recompensa.' };
    }
    next = applied;
  }
  // A rejected pure trade must not display its success message or consume a
  // turn. The exchange is atomic: insufficient gold and a full pack are no-ops.
  if (next === state && action.effects?.length === 1
    && action.effects[0]?.type === 'exchange-item') return state;
  if (action.message) next = { ...next, message: action.message };
  if (action.journal && typeof adapters.appendJournal === 'function') {
    next = adapters.appendJournal(next, action.journal);
  }
  return next;
}