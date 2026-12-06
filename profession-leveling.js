/* Profession-leveling estimates for WoW Forever. All money values are copper. */
(function (root) {
  "use strict";
  const chance = (skill, yellow, gray) =>
    skill >= gray ? 0 : skill < yellow ? 1 : (gray - skill) / (gray - yellow);

  function price(depth, vendors, id, quantity) {
    let left = quantity, ah = 0, cost = 0;
    const vendor = Number(vendors[id]) || 0;
    for (const [unit, stock] of depth[id] || []) {
      if (!left || (vendor && unit >= vendor)) break;
      if (!(unit > 0 && stock > 0)) continue;
      const bought = Math.min(left, stock);
      cost += bought * unit;
      ah += bought;
      left -= bought;
    }
    const fromVendor = vendor ? left : 0;
    return { cost: cost + fromVendor * vendor, ah, vendor: fromVendor, missing: left - fromVendor };
  }

  function plan(rows, start, target, depth = {}, vendors = {}, options = {}) {
    if (![start, target].every(Number.isInteger) || start < 1 || target > 300 || start >= target) {
      throw new RangeError("Enter two whole skill levels from 1 to 300, with the target above your current skill.");
    }
    const budget = options.budgetCopper;
    if (budget !== undefined && (!Number.isSafeInteger(budget) || budget < 0)) {
      throw new RangeError("The gold budget must be zero or more.");
    }
    let best;
    // Keep the original route on exact ties. Treat each candidate as a fresh run
    // so owned materials, auction depth and pattern purchases never leak between routes.
    for (const maxBatchSkill of [5, 4, 1]) {
      for (const patterns of options.patterns ? [false, true] : [false]) {
        const candidate = planByBatch(rows, start, target, depth, vendors, { ...options, patterns }, maxBatchSkill);
        if (!best || candidate.reached > best.reached ||
            (candidate.reached === best.reached && candidate.cost < best.cost)) best = candidate;
        // If no route can start, preserve an budget-blocked diagnostic from
        // any allowed recipe rather than attributing every stop to missing stock.
        if (best.reached === start && candidate.reached === start && candidate.budgetLimited) best.budgetLimited = true;
      }
    }
    return best;
  }

  function planByBatch(rows, start, target, depth, vendors, options, maxBatchSkill) {
    const budget = options.budgetCopper;
    let spent = 0, budgetLimited = false;
    const bought = new Map(), inventory = new Map(), learned = new Set(), steps = [];
    const ownedRemaining = new Map(), ownedUsed = new Map();
    for (const [id, qty] of Object.entries(options.owned || {})) {
      const item = Number(id);
      if (Number.isSafeInteger(item) && item > 0 && Number.isSafeInteger(qty) && qty > 0) ownedRemaining.set(item, qty);
    }
    let skill = start;
    const buy = (id, qty) => {
      const old = bought.get(id) || 0;
      const before = price(depth, vendors, id, old);
      const after = price(depth, vendors, id, old + qty);
      return after.missing ? null : after.cost - before.cost;
    };
    const basket = (reagents, qty, pattern) => {
      const additions = new Map();
      for (const [item, count] of reagents) additions.set(item, (additions.get(item) || 0) + count * qty);
      if (pattern) additions.set(pattern, (additions.get(pattern) || 0) + 1);
      let cost = 0;
      for (const [item, count] of additions) {
        const extra = buy(item, Math.max(0, count - (inventory.get(item) || 0) - (ownedRemaining.get(item) || 0)));
        if (extra === null) return null;
        cost += extra;
      }
      return { cost, additions };
    };
    // When the current plan hits short supply, try buying fewer up front rather than
    // treating the last low-price listing as available to every step.
    for (; skill < target;) {
      let best = null, blockedByBudget = false;
      const previous = steps.at(-1);
      for (const [spell, name, learn, yellow, gray, points, output, yieldQty, reagents, pattern, checkTrainer] of rows) {
        if (skill < learn || (pattern && !options.patterns) || (checkTrainer && options.strict)) continue;
        const p = chance(skill, yellow, gray);
        if (!(p > 0)) continue;
        const getPattern = pattern && !learned.has(spell) ? pattern : 0;
        const continuation = previous?.spell === spell;
        let next = skill, expected = continuation ? previous.expected : 0, estimated = false;
        let crafts = continuation ? previous.crafts : 0, additional = 0, actual = null;
        // Compare short batches instead of switching recipes every skill point.
        // Reduce the batch when stock or the remaining budget will not cover it.
        while (next < target && next < gray && next - skill < maxBatchSkill) {
          const probability = chance(next, yellow, gray);
          const trial = expected + 1 / probability;
          const trialCrafts = Math.ceil(trial - 1e-9);
          const trialAdditional = trialCrafts - (continuation ? previous.crafts : 0);
          const quote = basket(reagents, trialAdditional, getPattern);
          if (!quote) break;
          if (budget !== undefined && quote.cost > budget - spent) {
            blockedByBudget = true;
            break;
          }
          expected = trial;
          crafts = trialCrafts;
          additional = trialAdditional;
          actual = quote;
          estimated ||= probability < 1;
          next = Math.min(target, next + points);
        }
        if (!actual) continue;
        const patternCost = getPattern && !(ownedRemaining.get(getPattern) || inventory.get(getPattern)) ? buy(getPattern, 1) : 0;
        if (patternCost === null) continue;
        const rank = Math.max(0, actual.cost - patternCost) / (next - skill)
          + patternCost / Math.max(1, Math.min(gray, target) - skill);
        if (!best || rank < best.rank || (rank === best.rank && continuation)) {
          best = { spell, name, next, expected, crafts, additional, actual, getPattern,
            checkTrainer, output, yieldQty, continuation, rank, estimated };
        }
      }
      if (!best) {
        budgetLimited = blockedByBudget;
        break;
      }
      spent += best.actual.cost;
      for (const [item, count] of best.actual.additions) {
        const reuse = Math.min(count, inventory.get(item) || 0);
        if (reuse) inventory.set(item, inventory.get(item) - reuse);
        const fromBag = Math.min(count - reuse, ownedRemaining.get(item) || 0);
        if (fromBag) {
          ownedRemaining.set(item, ownedRemaining.get(item) - fromBag);
          ownedUsed.set(item, (ownedUsed.get(item) || 0) + fromBag);
        }
        const toBuy = count - reuse - fromBag;
        if (toBuy) bought.set(item, (bought.get(item) || 0) + toBuy);
      }
      if (best.getPattern) learned.add(best.spell);
      if (best.output) inventory.set(best.output, (inventory.get(best.output) || 0) + best.yieldQty * best.additional);
      if (best.continuation) {
        previous.to = best.next;
        previous.expected = best.expected;
        previous.crafts = best.crafts;
        previous.cost += best.actual.cost;
        previous.estimated ||= best.estimated;
      } else steps.push({ spell: best.spell, name: best.name, from: skill, to: best.next, crafts: best.crafts,
        expected: best.expected, estimated: best.estimated, cost: best.actual.cost,
        pattern: best.getPattern, checkTrainer: best.checkTrainer });
      skill = best.next;
    }
    const materials = [...bought].map(([id, quantity]) => ({ id, quantity, ...price(depth, vendors, id, quantity) }));
    const leftovers = [...inventory].flatMap(([id, quantity]) => quantity > 0 ? [{ id, quantity }] : []);
    return { leftovers, budgetLimited, reached: skill, complete: skill === target, steps, materials, ownedUsed: Object.fromEntries(ownedUsed),
      cost: materials.reduce((sum, row) => sum + row.cost, 0),
      totalCrafts: steps.reduce((sum, row) => sum + row.crafts, 0),
      estimated: steps.some(row => row.estimated) };
  }
  // Compare whole leftover batches against the current competing listing.
  // AH results are hypothetical sales, not bids or evidence of demand.
  function resale(leftovers, depth = {}, saleData = {}, vendorFallback = {}) {
    const rows = leftovers.map(({ id, quantity }) => {
      const [sell, bonding] = saleData[id] || [];
      const knownBonding = Number.isInteger(bonding);
      const blocked = knownBonding && ![0, 2, 3].includes(bonding);
      const unit = depth[id]?.[0]?.[0];
      const vendorUnit = Number.isSafeInteger(sell) && sell >= 0 ? sell : vendorFallback[id];
      const auction = !blocked && Number.isSafeInteger(unit) && unit > 0 ? Math.floor(unit * quantity * 95 / 100) : null;
      const vendor = Number.isSafeInteger(vendorUnit) && vendorUnit >= 0 ? vendorUnit * quantity : null;
      return { id, quantity, unit, auction, vendor, blocked };
    });
    const summarize = key => {
      const quoted = rows.filter(row => row[key] !== null);
      return { total: quoted.length ? quoted.reduce((sum, row) => sum + row[key], 0) : null, count: quoted.length };
    };
    return { rows, auction: summarize("auction"), vendor: summarize("vendor") };
  }

  const api = { chance, price, plan, resale };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ProfessionLeveling = api;
})(typeof globalThis === "object" ? globalThis : this);
