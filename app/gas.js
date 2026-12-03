/* YUMNAN household gas logic: LPG connections, cylinders and refills; piped gas (PNG) readings and bills.
   Pure functions only: no DOM and no network. The database computes durations and actual spend (lpg_cylinder_intervals,
   gas_actual_spend); this file mirrors the entry rules so most mistakes are caught before a request is sent, and it
   summarises what the database returns. Estimates are labelled as estimates and never added to actual spend.
   Money is whole paise in JavaScript; quantities keep their unit (kg or lb) and are never mixed. */
(function () {
  'use strict';
  var Y = (window.YUMNAN = window.YUMNAN || {});
  var G = (Y.gas = {});
  var V = Y.vehicles;

  G.KG_PER_LB = 0.45359237;
  /* Common cylinder sizes are offered; any other size can be typed, in kg or lb. */
  G.COMMON_SIZES = [5, 14.2, 19, 47.5];
  G.CONNECTION_TYPES = { domestic: 'Domestic', commercial: 'Commercial', other: 'Other' };
  G.STATUS = { active: 'Active', inactive: 'Inactive', archived: 'Archived' };
  G.PNG_STATUS = { active: 'Active', archived: 'Archived' };
  G.CYLINDER_TYPES = { refillable: 'Refillable', non_refillable: 'Non-refillable', bulk: 'Bulk tank', other: 'Other' };
  G.GAS_TYPES = { LPG: 'LPG', propane: 'Propane', butane: 'Butane', mixed: 'Mixed', other: 'Other' };
  G.OWNERSHIP = { owned: 'Owned', rented: 'Rented', provider_supplied: 'Provider supplied', other: 'Other' };
  G.PAYMENTS = { cash: 'Cash', upi: 'UPI', debit_card: 'Debit card', credit_card: 'Credit card', bank_transfer: 'Bank transfer', other: 'Other' };
  G.DELIVERY = { delivery: 'Delivery', collection: 'Collection' };
  G.BILLING = { monthly: 'Monthly', bimonthly: 'Every two months', quarterly: 'Quarterly' };
  G.UNITS = { kg: 'kg', lb: 'lb' };
  G.PNG_UNITS = { scm: 'standard cubic metres (SCM)', m3: 'cubic metres (m³)' };
  /* An average month, used only to turn a daily cost into an estimate. */
  G.DAYS_PER_MONTH = 30.4;

  function txt(x) { return x === null || x === undefined ? '' : String(x).trim(); }
  function fail(field, text) { return { error: { field: field, text: text } }; }
  function label(map, key) { return map[key] || '—'; }
  G.label = label;

  /* Quantities are converted to kilograms only for comparison; the stored unit is always kept. */
  G.toKg = function (qty, unit) {
    var q = Number(qty);
    if (!isFinite(q)) return NaN;
    return unit === 'lb' ? q * G.KG_PER_LB : q;
  };
  G.sizeText = function (value, unit) {
    if (value === null || value === undefined || value === '') return 'Size not recorded';
    return String(Number(value)) + ' ' + (unit || 'kg');
  };
  G.isUnknownSize = function (cyl) { return !cyl || cyl.size_value === null || cyl.size_value === undefined; };

  /* ---------- LPG refill entry ---------- */
  /* Mirrors clean_lpg_refill(). ctx: { today, cylinderSize: { value, unit } | null }.
     Returns { details } with string values, or { error: { field, text } }. */
  G.refillEntry = function (values, ctx) {
    var v = values || {}, cs = ctx.cylinderSize || null;
    var on = txt(v.refill_on);
    if (!V.validDate(on)) return fail('refill_on', 'Choose the refill date.');
    if (on > ctx.today) return fail('refill_on', 'The refill cannot be in the future.');

    var q = txt(v.quantity), qu = txt(v.quantity_unit) || (cs && cs.unit) || 'kg';
    if (!q) {
      if (!cs || cs.value === null || cs.value === undefined) return fail('quantity', 'Enter the quantity filled, or set the cylinder size first.');
    } else {
      if (!/^\d{1,6}(\.\d{1,3})?$/.test(q) || Number(q) <= 0) return fail('quantity', 'Enter the quantity filled, greater than zero, to three decimal places at most.');
      if (!G.UNITS[qu]) return fail('quantity_unit', 'Choose kilograms or pounds for the quantity.');
    }

    var price = txt(v.refill_price), dlv = txt(v.delivery_charge), add = txt(v.additional_charges), disc = txt(v.discount), paid = txt(v.total_paid);
    var amounts = { refill_price: price, delivery_charge: dlv, additional_charges: add, discount: disc };
    var cents = {};
    var keys = Object.keys(amounts);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], raw = amounts[k];
      if (raw === '') { cents[k] = 0; continue; }
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) return fail(k, 'Enter the amount as a number such as 450 or 450.50.');
      cents[k] = V.toCents(raw);
    }
    if (price === '') return fail('refill_price', 'Enter the refill price.');
    var calc = cents.refill_price + cents.delivery_charge + cents.additional_charges - cents.discount;
    if (calc < 0) return fail('discount', 'The discount is larger than the charges.');
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(paid) || V.toCents(paid) <= 0) return fail('total_paid', 'Enter the total amount paid, greater than zero.');
    var paidC = V.toCents(paid);
    var note = txt(v.difference_note);
    if (paidC !== calc && !note) {
      return fail('difference_note', 'The total paid (' + V.fromCents(paidC) + ') differs from the calculated total (' + V.fromCents(calc) + '). Explain the difference.');
    }
    var pay = txt(v.payment_method);
    if (pay && !G.PAYMENTS[pay]) return fail('payment_method', 'Choose a payment method from the list.');
    var mode = txt(v.delivery_mode) || 'delivery';
    if (!G.DELIVERY[mode]) return fail('delivery_mode', 'Choose delivery or collection.');
    if (txt(v.distributor).length > 80) return fail('distributor', 'Keep the distributor to 80 characters.');
    if (txt(v.receipt_ref).length > 60) return fail('receipt_ref', 'Keep the receipt reference to 60 characters.');
    if (txt(v.notes).length > 500) return fail('notes', 'Keep the notes to 500 characters.');
    if (note.length > 300) return fail('difference_note', 'Keep the explanation to 300 characters.');

    return {
      details: {
        refill_on: on, quantity: q, quantity_unit: q ? qu : '', refill_price: price, delivery_charge: dlv, additional_charges: add,
        discount: disc, total_paid: paid, difference_note: note, distributor: txt(v.distributor), payment_method: pay,
        delivery_mode: mode, receipt_ref: txt(v.receipt_ref), notes: txt(v.notes)
      },
      totals: { calculated: calc, paid: paidC, difference: paidC - calc }
    };
  };

  /* Live totals for the refill form: the calculated total and the gap to what was actually paid. */
  G.refillTotals = function (values) {
    var v = values || {};
    var c = function (x) { var t = txt(x); return t === '' ? 0 : V.toCents(t); };
    var bad = [v.refill_price, v.delivery_charge, v.additional_charges, v.discount, v.total_paid].some(function (x) { var t = txt(x); return t !== '' && isNaN(V.toCents(t)); });
    if (bad) return null;
    var calc = c(v.refill_price) + c(v.delivery_charge) + c(v.additional_charges) - c(v.discount);
    var paid = txt(v.total_paid) === '' ? null : c(v.total_paid);
    return { calculated: calc, paid: paid, difference: paid === null ? null : paid - calc, needsNote: paid !== null && paid !== calc };
  };

  /* Prefill from the previous refill of the same cylinder. Only the date and the distributor are carried over:
     price, quantity, charges and the total are never assumed to be unchanged. */
  G.prefillFrom = function (prev, today) {
    if (!prev) return { refill_on: today, distributor: '' };
    return { refill_on: today, distributor: prev.distributor || '', delivery_mode: prev.delivery_mode || 'delivery' };
  };

  /* A duplicate guard for the form: the same reference is reused until the entry changes. */
  G.fingerprint = function (details, accountId, cylinderId) {
    return JSON.stringify(details) + '|' + accountId + '|' + cylinderId;
  };

  /* ---------- cylinder duration intelligence ---------- */
  /* rows: lpg_cylinder_intervals() output for one cylinder. A measured period runs from one refill to the next refill
     of the same physical cylinder. The period's cost is the refill that started it. One refill gives no average. */
  G.cylinderStats = function (rows, today) {
    var list = (rows || []).slice().sort(function (a, b) { return a.start_on < b.start_on ? -1 : a.start_on > b.start_on ? 1 : 0; });
    var measured = list.filter(function (r) { return r.status === 'measured'; });
    var last = null;
    list.forEach(function (r) { var d = r.end_on || r.start_on; if (!last || d > last) last = d; });
    var out = {
      lastRefillOn: last, daysSince: null, periods: measured.length, previousDays: null, average: null,
      shortest: null, longest: null, averageDailyCost: null, estimatedMonthly: null, nextEstimateOn: null,
      currency: measured.length ? measured[0].currency : (list.length ? list[0].currency : null), refillCount: list.length
    };
    if (last) out.daysSince = Math.round((Date.parse(today) - Date.parse(last)) / 86400000);
    if (!measured.length) return out;

    var days = measured.map(function (r) { return Number(r.days); });
    var totalDays = days.reduce(function (a, b) { return a + b; }, 0);
    out.previousDays = days[days.length - 1];
    out.average = Math.round((totalDays / days.length) * 10) / 10;
    if (days.length >= 2) { out.shortest = Math.min.apply(null, days); out.longest = Math.max.apply(null, days); }

    var costC = measured.reduce(function (a, r) { return a + V.toCents(String(r.start_total)); }, 0);
    out.averageDailyCost = Math.round(costC / totalDays); // whole paise per day
    out.estimatedMonthly = Math.round(out.averageDailyCost * G.DAYS_PER_MONTH);
    if (last) {
      var nx = new Date(Date.parse(last) + Math.round(out.average) * 86400000);
      out.nextEstimateOn = nx.toISOString().slice(0, 10);
    }
    return out;
  };

  /* ---------- price history (user-entered records only) ---------- */
  /* refills: non-archived refills with refill_price, delivery_charge, quantity, quantity_unit, distributor, refill_on.
     Price per kg is used only where the quantity is known; a refill without quantity still shows its price. */
  G.priceHistory = function (refills) {
    var rows = (refills || []).slice().sort(function (a, b) { return a.refill_on < b.refill_on ? -1 : a.refill_on > b.refill_on ? 1 : (a.id < b.id ? -1 : 1); })
      .map(function (r) {
        var kg = r.quantity === null || r.quantity === undefined ? null : G.toKg(r.quantity, r.quantity_unit);
        var price = V.toCents(String(r.refill_price));
        return {
          id: r.id, on: r.refill_on, distributor: r.distributor || '', priceC: price, deliveryC: V.toCents(String(r.delivery_charge || 0)),
          perKgC: kg && isFinite(kg) && kg > 0 ? Math.round(price / kg) : null, currency: r.currency
        };
      });
    var out = { rows: rows, latest: null, previous: null, changeC: null, changePct: null, deliveryChanges: [], providers: [] };
    var comparable = rows.filter(function (r) { return r.perKgC !== null; });
    var src = comparable.length >= 2 ? comparable : rows;
    var key = comparable.length >= 2 ? 'perKgC' : 'priceC';
    if (src.length >= 2) {
      out.latest = src[src.length - 1];
      out.previous = src[src.length - 2];
      out.changeC = out.latest[key] - out.previous[key];
      out.changePct = out.previous[key] ? Math.round((out.changeC / out.previous[key]) * 1000) / 10 : null;
      out.basis = key === 'perKgC' ? 'per kg' : 'per refill';
    } else if (src.length === 1) {
      out.latest = src[0];
      out.basis = key === 'perKgC' ? 'per kg' : 'per refill';
    }
    for (var i = 1; i < rows.length; i++) {
      if (rows[i].deliveryC !== rows[i - 1].deliveryC) {
        out.deliveryChanges.push({ on: rows[i].on, from: rows[i - 1].deliveryC, to: rows[i].deliveryC, changeC: rows[i].deliveryC - rows[i - 1].deliveryC });
      }
    }
    // Provider comparison: the latest entry for each distributor, shown only when more than one distributor has data.
    var byName = {};
    rows.forEach(function (r) { if (r.distributor) byName[r.distributor] = r; });
    var names = Object.keys(byName);
    if (names.length >= 2) {
      out.providers = names.map(function (n) { return { distributor: n, on: byName[n].on, priceC: byName[n].priceC, perKgC: byName[n].perKgC }; })
        .sort(function (a, b) { return (a.perKgC !== null && b.perKgC !== null ? a.perKgC - b.perKgC : a.priceC - b.priceC); });
    }
    return out;
  };

  /* ---------- household analytics ---------- */
  /* spend: rows from gas_actual_spend() (kind, currency, amount, entries). Only linked expenses count as actual spend. */
  G.actualSpend = function (spend) {
    var by = {};
    (spend || []).forEach(function (r) {
      var k = r.kind + '|' + r.currency;
      by[k] = by[k] || { kind: r.kind, currency: r.currency, cents: 0, entries: 0 };
      by[k].cents += V.toCents(String(r.amount));
      by[k].entries += Number(r.entries);
    });
    return Object.keys(by).sort().map(function (k) { return by[k]; });
  };

  /* Refill-level summary for a period: count, total, average cost and average daily cost from periods that start inside it. */
  G.refillSummary = function (refills, from, to) {
    var rows = (refills || []).filter(function (r) { return !r.archived && r.refill_on >= from && r.refill_on <= to; });
    var byCur = {};
    rows.forEach(function (r) {
      var c = r.currency;
      byCur[c] = byCur[c] || { currency: c, count: 0, cents: 0 };
      byCur[c].count += 1;
      byCur[c].cents += V.toCents(String(r.total_paid));
    });
    var list = Object.keys(byCur).sort().map(function (c) {
      var b = byCur[c];
      return { currency: c, count: b.count, cents: b.cents, averageCents: Math.round(b.cents / b.count) };
    });
    return { count: rows.length, byCurrency: list };
  };

  /* Groups refills by connection or by cylinder so spend is shown per connection and per cylinder. */
  G.spendBy = function (refills, key, from, to) {
    var groups = {};
    (refills || []).forEach(function (r) {
      if (r.archived || r.refill_on < from || r.refill_on > to) return;
      var g = groups[r[key]] = groups[r[key]] || { id: r[key], currency: r.currency, count: 0, cents: 0 };
      g.count += 1; g.cents += V.toCents(String(r.total_paid));
    });
    return Object.keys(groups).map(function (k) { return groups[k]; });
  };

  /* Filters for refill history. Search matches distributor, receipt reference and notes. */
  G.filterRefills = function (refills, f) {
    var q = txt(f && f.q).toLowerCase();
    return (refills || []).filter(function (r) {
      if (!!r.archived !== !!(f && f.archived)) return false;
      if (f && f.connection && r.connection_id !== f.connection) return false;
      if (f && f.cylinder && r.cylinder_id !== f.cylinder) return false;
      if (f && f.from && r.refill_on < f.from) return false;
      if (f && f.to && r.refill_on > f.to) return false;
      if (q) {
        var hay = [r.distributor, r.receipt_ref, r.notes].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) { return a.refill_on < b.refill_on ? 1 : a.refill_on > b.refill_on ? -1 : 0; });
  };

  /* ---------- piped gas ---------- */
  /* Mirrors clean_png_reading() and the chain rule. ctx: { today, connectionOn, readings: non-archived readings of the same
     connection, editingId }. Consumption is current minus previous and is never negative. */
  G.pngEntry = function (values, ctx) {
    var v = values || {};
    var on = txt(v.read_on);
    if (!V.validDate(on)) return fail('read_on', 'Choose the reading date.');
    if (on > ctx.today) return fail('read_on', 'The reading cannot be in the future.');
    if (ctx.connectionOn && on < ctx.connectionOn) return fail('read_on', 'The reading is before the connection date.');
    var prev = txt(v.previous_reading), cur = txt(v.current_reading);
    if (!/^\d{1,11}(\.\d{1,3})?$/.test(prev)) return fail('previous_reading', 'Enter the previous meter reading.');
    if (!/^\d{1,11}(\.\d{1,3})?$/.test(cur)) return fail('current_reading', 'Enter the current meter reading.');
    var p = Number(prev), c = Number(cur);
    if (c < p) return fail('current_reading', 'The current reading is lower than the previous one. Negative consumption is not allowed.');
    var unit = txt(v.reading_unit) || 'scm';
    if (!G.PNG_UNITS[unit]) return fail('reading_unit', 'Choose the unit of the meter reading.');

    var list = (ctx.readings || []).filter(function (r) { return r.id !== ctx.editingId && !r.archived; });
    if (list.some(function (r) { return r.read_on === on; })) return fail('read_on', 'A reading already exists for that date.');
    var before = list.filter(function (r) { return r.read_on < on; }).sort(function (a, b) { return a.read_on < b.read_on ? 1 : -1; })[0];
    if (before && Number(before.current_reading) !== p) {
      return fail('previous_reading', 'The previous reading must be the last reading before this date (' + before.current_reading + ').');
    }
    var after = list.filter(function (r) { return r.read_on > on; }).sort(function (a, b) { return a.read_on < b.read_on ? -1 : 1; })[0];
    if (after && c > Number(after.previous_reading)) {
      return fail('current_reading', 'This reading overlaps the reading on ' + after.read_on + '. Check the figures.');
    }

    var up = txt(v.unit_price);
    if (up && !/^\d{1,8}(\.\d{1,4})?$/.test(up)) return fail('unit_price', 'Enter the price per unit as a number.');
    var fx = txt(v.fixed_charges) || '0', tx = txt(v.taxes) || '0', ds = txt(v.discounts) || '0';
    for (var k = 0; k < 3; k++) {
      var raw = [fx, tx, ds][k];
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) return fail(['fixed_charges', 'taxes', 'discounts'][k], 'Enter the amount as a number such as 40 or 40.50.');
    }
    var bill = txt(v.bill_amount), paidOn = txt(v.payment_date);
    if (bill && !/^\d{1,12}(\.\d{1,2})?$/.test(bill)) return fail('bill_amount', 'Enter the bill amount as a number.');
    if (bill && V.toCents(bill) <= 0) return fail('bill_amount', 'The bill amount must be greater than zero.');
    if (bill && !V.validDate(paidOn)) return fail('payment_date', 'Enter the date the bill was paid.');
    if (!bill && paidOn) return fail('bill_amount', 'Enter the bill amount that was paid on that date.');
    if (txt(v.notes).length > 500) return fail('notes', 'Keep the notes to 500 characters.');

    // Only the fields the database accepts: consumption is derived there, never sent.
    var reading = { read_on: on, previous_reading: prev, current_reading: cur, reading_unit: unit,
      unit_price: up, fixed_charges: fx, taxes: tx, discounts: ds, bill_amount: bill, payment_date: bill ? paidOn : '', notes: txt(v.notes) };
    return { details: reading, consumption: c - p, calculated: G.pngBill(reading) };
  };

  /* Calculated bill in paise: consumption × unit price + fixed charges + taxes − discounts. The actual bill may differ. */
  G.pngBill = function (r) {
    var cons = Number(r.current_reading) - Number(r.previous_reading);
    var energy = r.unit_price ? Math.round(cons * Number(r.unit_price) * 100) : 0;
    return energy + V.toCents(String(r.fixed_charges || 0)) + V.toCents(String(r.taxes || 0)) - V.toCents(String(r.discounts || 0));
  };

  /* Monthly consumption and bill summary from the readings of one connection (not archived). */
  G.pngStats = function (readings) {
    var list = (readings || []).filter(function (r) { return !r.archived; }).sort(function (a, b) { return a.read_on < b.read_on ? -1 : 1; });
    if (!list.length) return { count: 0, latest: null, averageConsumption: null, averageBillCents: null, lastBillCents: null };
    var cons = list.map(function (r) { return Number(r.current_reading) - Number(r.previous_reading); });
    var bills = list.filter(function (r) { return r.bill_amount !== null && r.bill_amount !== undefined; });
    return {
      count: list.length,
      latest: list[list.length - 1],
      averageConsumption: Math.round((cons.reduce(function (a, b) { return a + b; }, 0) / cons.length) * 100) / 100,
      averageBillCents: bills.length ? Math.round(bills.reduce(function (a, r) { return a + V.toCents(String(r.bill_amount)); }, 0) / bills.length) : null,
      lastBillCents: bills.length ? V.toCents(String(bills[bills.length - 1].bill_amount)) : null
    };
  };

  /* Money text: "INR 1,050.00" style without locale surprises. */
  G.money = function (cur, cents) {
    if (cents === null || cents === undefined || isNaN(cents)) return '—';
    return (cur ? cur + ' ' : '') + V.fromCents(cents);
  };
})();
