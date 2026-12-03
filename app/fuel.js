/* YUMNAN fuel logic: entry validation, live totals, odometer warnings, purchase history filters and sorting,
   and mileage summaries. Pure functions only: no DOM and no network. Mileage intervals come from the database
   (vehicle_fuel_intervals), so this file only summarises them. Units are never mixed: each fuel type has one unit. */
(function () {
  'use strict';
  var Y = (window.YUMNAN = window.YUMNAN || {});
  var F = (Y.fuel = {});
  var V = Y.vehicles;

  F.KINDS = {
    petrol: { label: 'Petrol', unit: 'L', efficiency: 'km/L' },
    diesel: { label: 'Diesel', unit: 'L', efficiency: 'km/L' },
    cng: { label: 'CNG', unit: 'kg', efficiency: 'km/kg' },
    electric: { label: 'EV charging', unit: 'kWh', efficiency: 'km/kWh' }
  };
  /* Which fuel types a vehicle may record, from its fuel type. LPG has no Transport category yet, so it is refused. */
  F.KINDS_FOR_VEHICLE = { petrol: ['petrol'], diesel: ['diesel'], cng: ['cng'], electric: ['electric'], hybrid: ['petrol', 'diesel', 'electric'], other: ['petrol', 'diesel', 'cng', 'electric'] };
  F.STATUS_LABEL = { measured: 'Measured', open: 'Open (no full tank yet)', missing_reading: 'Missing reading', invalid_odometer: 'Reading lower than before', invalid_quantity: 'No fuel recorded' };
  /* A single fill that moves the odometer by more than this is flagged, but still accepted. */
  F.LARGE_JUMP_KM = 1500;
  var MONTHS_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function txt(x) { return x === null || x === undefined ? '' : String(x).trim(); }
  function hasValue(x) { return x !== null && x !== undefined && x !== ''; }
  function fail(field, text) { return { error: { field: field, text: text } }; }
  function kindLabel(k) { return F.KINDS[k] ? F.KINDS[k].label : '—'; }
  F.kindLabel = kindLabel;

  F.unitFor = function (kind) { return F.KINDS[kind] ? F.KINDS[kind].unit : ''; };
  F.efficiencyUnit = function (kind) { return F.KINDS[kind] ? F.KINDS[kind].efficiency : ''; };

  /* Validates one entry the way the database does, so most mistakes are caught before a request is sent.
     values: form fields as strings. ctx: { today, vehicleFuel }. Returns { details } or { error: { field, text } }. */
  F.entryDetails = function (values, ctx) {
    var v = values || {};
    var date = txt(v.occurred_on), time = txt(v.occurred_time) || '12:00';
    if (!V.validDate(date)) return fail('occurred_on', 'Choose the date of the fill.');
    if (!/^\d{2}:\d{2}$/.test(time)) return fail('occurred_time', 'Enter the time as hours and minutes.');
    if (date > ctx.today) return fail('occurred_on', 'The fill cannot be in the future.');

    var kind = txt(v.fuel_kind);
    if (ctx.vehicleFuel === 'lpg') return fail('fuel_kind', 'Fuel records for LPG vehicles are not supported yet.');
    var allowed = F.KINDS_FOR_VEHICLE[ctx.vehicleFuel] || F.KINDS_FOR_VEHICLE.other;
    if (!F.KINDS[kind]) return fail('fuel_kind', 'Choose a fuel type from the list.');
    if (allowed.indexOf(kind) < 0) return fail('fuel_kind', 'This vehicle does not take ' + kindLabel(kind) + '.');

    var q = txt(v.quantity), p = txt(v.unit_price), t = txt(v.total_amount);
    if (!/^\d{1,7}(\.\d{1,3})?$/.test(q) || Number(q) <= 0) return fail('quantity', 'Enter the quantity bought in ' + F.unitFor(kind) + ', greater than zero, to three decimal places at most.');
    if (!/^\d{1,9}(\.\d{1,3})?$/.test(p) || Number(p) <= 0) return fail('unit_price', 'Enter the price per ' + F.unitFor(kind) + ', greater than zero.');
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(t) || Number(t) <= 0) return fail('total_amount', 'Enter the total amount paid, greater than zero.');
    if (Math.abs(Number(q) * Number(p) - Number(t)) > Math.max(0.5, Number(q) * 0.001)) {
      return fail('total_amount', 'The total does not match quantity × price. Check the three figures.');
    }

    var odo = txt(v.odometer), reset = v.starts_new_odometer === 'true';
    if (odo && !/^\d{1,7}$/.test(odo)) return fail('odometer', 'Enter the odometer reading as a whole number.');
    if (!odo && reset) return fail('odometer', 'Starting a new odometer series needs the reading.');
    if (v.is_full !== 'true' && v.is_full !== 'false') return fail('is_full', 'Say whether the tank was filled completely.');

    var pay = txt(v.payment_method);
    if (pay && !V.PAYMENTS[pay]) return fail('payment_method', 'Choose a payment method from the list.');
    var station = txt(v.station_name), place = txt(v.location), notes = txt(v.notes);
    if (station.length > 80) return fail('station_name', 'Keep the station name to 80 characters.');
    if (place.length > 120) return fail('location', 'Keep the location to 120 characters.');
    if (notes.length > 500) return fail('notes', 'Keep the notes to 500 characters.');

    var details = {
      occurred_at: date + 'T' + time, fuel_kind: kind, quantity: q, unit_price: p, total_amount: t,
      is_full: v.is_full, starts_new_odometer: reset ? 'true' : 'false'
    };
    if (odo) details.odometer = odo;
    if (station) details.station_name = station;
    if (place) details.location = place;
    if (pay) details.payment_method = pay;
    if (notes) details.notes = notes;
    return { details: details };
  };

  /* The total shown while typing. Returns '' until quantity and price are both valid. */
  F.liveTotal = function (quantity, unitPrice) {
    var q = txt(quantity), p = txt(unitPrice);
    if (!/^\d{1,7}(\.\d{1,3})?$/.test(q) || !/^\d{1,9}(\.\d{1,3})?$/.test(p)) return '';
    return (Math.round(Number(q) * Number(p) * 100) / 100).toFixed(2);
  };

  /* A timestamp shown in the household's time zone, as calendar date and time. Dates and months are always
     taken this way, so a fill at 00:30 in India is not filed under the previous day in UTC. */
  F.localParts = function (iso, tz) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return { date: '', time: '' };
    var parts = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
    return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute };
  };
  function dateOf(r) { return r.local_date || String(r.occurred_at).slice(0, 10); }
  function stampOf(r) { return r.local_stamp || String(r.occurred_at); }

  /* The most recent reading recorded before a given local moment, ignoring archived records. Null when there is none. */
  F.previousReading = function (records, vehicleId, before) {
    var best = null;
    (records || []).forEach(function (r) {
      if (r.vehicle_id !== vehicleId || r.archived || !hasValue(r.odometer)) return;
      if (before && stampOf(r) >= before) return;
      if (!best || stampOf(r) > stampOf(best)) best = r;
    });
    return best ? best : null;
  };

  /* Warnings never block a save: a lower reading may be a correction, and a new odometer is recorded with a flag. */
  F.odometerWarning = function (odometer, previous, startsNew) {
    if (!hasValue(odometer) || !previous || startsNew) return null;
    var now = Number(odometer), was = Number(previous.odometer);
    if (now < was) return { kind: 'lower', text: 'This reading is lower than the last one (' + was + ' km). If the odometer was replaced or reset, tick the option for a new odometer series.' };
    if (now - was > F.LARGE_JUMP_KM) return { kind: 'jump', text: 'This is ' + (now - was) + ' km since the last reading. Check the figure before saving.' };
    return null;
  };

  /* Purchase history: filter by vehicle, fuel type, date range, station text, archive state. */
  F.filterRecords = function (records, f) {
    var o = f || {}, q = txt(o.q).toLowerCase();
    return (records || []).filter(function (r) {
      if (!!r.archived !== !!o.archived) return false;
      if (o.vehicle && r.vehicle_id !== o.vehicle) return false;
      if (o.kind && r.fuel_kind !== o.kind) return false;
      var d = dateOf(r);
      if (o.from && d < o.from) return false;
      if (o.to && d > o.to) return false;
      if (o.station && txt(r.station_name).toLowerCase().indexOf(String(o.station).toLowerCase()) < 0) return false;
      if (q) {
        var hay = [r.station_name, r.location, r.notes, kindLabel(r.fuel_kind), d].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  };

  F.SORTS = { date_desc: 'Newest first', date_asc: 'Oldest first', total_desc: 'Highest total', price_asc: 'Lowest price per unit', price_desc: 'Highest price per unit' };
  F.sortRecords = function (records, key) {
    var rows = (records || []).slice();
    var cmp = {
      date_desc: function (a, b) { return String(b.occurred_at) < String(a.occurred_at) ? -1 : String(b.occurred_at) > String(a.occurred_at) ? 1 : 0; },
      date_asc: function (a, b) { return String(a.occurred_at) < String(b.occurred_at) ? -1 : String(a.occurred_at) > String(b.occurred_at) ? 1 : 0; },
      total_desc: function (a, b) { return V.toCents(b.total_amount) - V.toCents(a.total_amount); },
      price_asc: function (a, b) { return Number(a.unit_price) - Number(b.unit_price); },
      price_desc: function (a, b) { return Number(b.unit_price) - Number(a.unit_price); }
    };
    return rows.sort(cmp[key] || cmp.date_desc);
  };

  /* Unit price history, oldest first, for the price chart and table. Uses the same filters as the history. */
  F.priceHistory = function (records, f) {
    return F.sortRecords(F.filterRecords(records, f), 'date_asc').map(function (r) {
      return { date: dateOf(r), unit_price: Number(r.unit_price), kind: r.fuel_kind, station: r.station_name || '', vehicle_id: r.vehicle_id, currency: r.currency };
    });
  };

  /* Summary of one vehicle's measured mileage. Only measured (full-tank to full-tank) intervals count as actual figures.
     intervals: rows from vehicle_fuel_intervals. Incomplete and invalid intervals are counted but never averaged. */
  F.mileageSummary = function (intervals) {
    var rows = (intervals || []).filter(function (r) { return r.status === 'measured'; });
    var out = { measured: rows.length, incomplete: (intervals || []).filter(function (r) { return r.status !== 'measured'; }).length,
      last: null, best: null, average: null, distance: 0, costPerKm: null, currency: null, complete: rows.length > 0 };
    if (!rows.length) return out;
    var sorted = rows.slice().sort(function (a, b) { return String(a.end_on) < String(b.end_on) ? -1 : 1; });
    var fuel = 0, cents = 0;
    rows.forEach(function (r) {
      fuel += Number(r.quantity); out.distance += Number(r.distance); cents += V.toCents(r.cost); out.currency = out.currency || r.currency;
      if (out.best === null || Number(r.mileage) > out.best) out.best = Number(r.mileage);
    });
    out.last = Number(sorted[sorted.length - 1].mileage);
    out.average = Math.round((out.distance / fuel) * 100) / 100;
    out.costPerKm = out.distance ? V.fromCents(Math.round(cents / out.distance)) : null;
    out.unit = F.efficiencyUnit(rows[0].fuel_kind);
    return out;
  };

  /* Spend and distance per month for the household chart. Distance is credited to the month the measured interval ended. */
  F.monthly = function (records, intervals) {
    var map = {};
    function bucket(month, cur) {
      var key = month + '|' + (cur || '');
      if (!map[key]) map[key] = { month: month, currency: cur || '', spendCents: 0, distance: 0, litres: 0 };
      return map[key];
    }
    (records || []).forEach(function (r) {
      if (r.archived) return;
      var b = bucket(dateOf(r).slice(0, 7), r.currency);
      b.spendCents += V.toCents(r.total_amount);
    });
    (intervals || []).forEach(function (r) {
      if (r.status !== 'measured') return;
      var b = bucket(String(r.end_local_date || r.end_on).slice(0, 7), r.currency);
      b.distance += Number(r.distance);
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      return a.month < b.month ? -1 : a.month > b.month ? 1 : a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0;
    });
  };
  F.monthLabel = function (ym) {
    var p = ym.split('-');
    return (MONTHS_NAMES[Number(p[1]) - 1] || '') + ' ' + p[0];
  };

  /* Fuel spend per currency across the given records, in whole paise. Archived records are excluded. */
  F.spendByCurrency = function (records) {
    return V.sumByCurrency((records || []).filter(function (r) { return !r.archived; }), 'total_amount');
  };
  F.spendText = function (byCurrency) {
    return Object.keys(byCurrency).sort().map(function (c) { return c + ' ' + V.fromCents(byCurrency[c]); }).join(' · ');
  };
})();
