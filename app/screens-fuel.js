/* YUMNAN fuel screens: the vehicle Fuel tab (entry, edit, history, mileage intervals) and the household fuel
   and mileage page (monthly spend and distance, price trend, fuel against maintenance spend). Everything is read and
   written through Supabase (RLS and security-definer functions). Mileage is computed in the database; the browser
   only summarises the intervals it is given. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, V = Y.vehicles, F = Y.fuel;
  var S = (Y.screens = Y.screens || {});

  /* Filter choices survive re-rendering, so typing never loses what someone has entered. */
  var UI = {
    hist: { q: '', kind: '', from: '', to: '', station: '', sort: 'date_desc', archived: false },
    price: { vehicle: '', kind: '', from: '', to: '', station: '' }
  };
  var keyState = { fp: '', key: '' };
  var SORT_KEYS = Object.keys(F.SORTS);

  function t(x) { return x === null || x === undefined ? '' : String(x); }
  function esc(x) { return E(t(x)); }
  function today() { return V.isoDate(new Date()); }
  function newKey() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = new Uint8Array(16); window.crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  /* Forces the next draw to reload the household from the database. */
  function reloadVehicles() { Y.vehicleState = null; Y.route(); }
  function fxBusy(form, on) {
    var b = form.querySelector('button[type="submit"]');
    if (b) { b.disabled = on; b.setAttribute('aria-busy', String(on)); }
  }
  function fxValues(form, keys) {
    var o = {};
    keys.forEach(function (k) {
      var el = form.elements && form.elements.namedItem ? form.elements.namedItem(k) : form[k];
      o[k] = el ? el.value : '';
    });
    return o;
  }
  function fxShow(form, setError, id, text) {
    var el = form.querySelector('#' + id);
    if (el) {
      var d = el.closest('details');
      while (d) { d.open = true; d = d.parentElement ? d.parentElement.closest('details') : null; }
    }
    setError(form, id, text);
  }
  function fxMoney(cur, amount) {
    var c = V.toCents(amount);
    return isNaN(c) || t(amount) === '' ? '—' : esc(cur) + ' ' + V.fromCents(c);
  }
  function fxSpend(byCur) {
    var txt = F.spendText(byCur);
    return txt ? esc(txt) : 'Nothing recorded yet';
  }
  function kindsFor(v) { return F.KINDS_FOR_VEHICLE[v.fuel_type] || F.KINDS_FOR_VEHICLE.other; }
  function vehicleById(st, id) { return st.vehicles.filter(function (v) { return v.id === id; })[0] || null; }
  function byKind(rows) {
    var o = {};
    rows.forEach(function (r) { (o[r.fuel_kind] = o[r.fuel_kind] || []).push(r); });
    return o;
  }
  /* Mileage is summarised separately for each fuel type, so a hybrid's petrol and electric figures are never mixed. */
  function summariesFor(intervals) {
    var groups = byKind(intervals || []);
    return Object.keys(groups).sort().map(function (k) { return { kind: k, s: F.mileageSummary(groups[k]) }; });
  }
  function summaryText(s) {
    if (!s.complete) return 'No measured mileage yet. A measured figure needs two full-tank fills with readings.';
    return 'Last ' + s.last + ' · average ' + s.average + ' · best ' + s.best + ' ' + s.unit +
      ' (' + s.measured + ' measured interval' + (s.measured === 1 ? '' : 's') + ')' +
      (s.costPerKm ? ' · cost per km ' + esc(s.currency) + ' ' + s.costPerKm + ' (measured intervals only)' : '');
  }

  /* ---------- the vehicle Fuel tab ---------- */
  function intervalTable(intervals) {
    if (!intervals || !intervals.length) return '<p class="muted">No fills recorded yet, so there are no intervals.</p>';
    return '<ul class="veh-cards">' + intervals.map(function (r) {
      var measured = r.status === 'measured';
      return '<li class="veh-row"><div><strong>' + esc(F.kindLabel(r.fuel_kind)) + ' · ' + esc(F.STATUS_LABEL[r.status] || r.status) + '</strong>' +
        '<span class="muted small">' + (r.end_on ? esc(r.end_local_date || t(r.end_on).slice(0, 10)) : 'Since ' + esc(r.start_local_date || '')) + '</span></div>' +
        '<div class="small">' +
        (measured ? esc(r.distance) + ' km on ' + esc(r.quantity) + ' ' + esc(r.quantity_unit) + ' = ' + esc(r.mileage) + ' ' + esc(F.efficiencyUnit(r.fuel_kind))
          : (r.status === 'open' ? esc(r.quantity) + ' ' + esc(r.quantity_unit) + ' added since the last full tank' : 'Not used for mileage'))  +
        '</div></li>';
    }).join('') + '</ul>';
  }

  function recordRow(st, r) {
    var v = vehicleById(st, r.vehicle_id) || { fuel_type: 'other' };
    var unit = F.unitFor(r.fuel_kind);
    var edits = st.fuelHistory[r.id] || 0;
    return '<li class="veh-row"><div><strong>' + esc(F.kindLabel(r.fuel_kind)) + ' · ' + esc(r.quantity) + ' ' + esc(unit) + '</strong>' +
      '<span class="muted small">' + esc(r.local_date) + ' ' + esc(r.local_time) + (r.odometer !== null && r.odometer !== undefined ? ' · ' + esc(r.odometer) + ' km' : '') +
      (r.station_name ? ' · ' + esc(r.station_name) : '') + '</span></div>' +
      '<div class="small">' + fxMoney(r.currency, r.total_amount) + ' at ' + esc(r.currency) + ' ' + esc(r.unit_price) + ' per ' + esc(unit) +
      ' · ' + (r.is_full ? 'full tank' : 'partial fill') + (r.starts_new_odometer ? ' · new odometer series' : '') +
      (edits ? ' · edited ' + edits + ' time' + (edits === 1 ? '' : 's') : '') + (r.archived ? ' · archived' : '') + '</div>' +
      '<details class="veh-section"><summary>Edit or archive</summary>' + fuelForm(st, v, st.hid, r) +
      '<div class="row-wrap mt12"><button class="btn btn-secondary btn-small" type="button" data-action="fuel-archive" data-id="' + esc(r.id) + '" data-archive="' + (r.archived ? 'false' : 'true') + '">' + (r.archived ? 'Restore' : 'Archive') + '</button></div></details></li>';
  }

  function histResults(st, vid) {
    var recs = st.fuelRecords.filter(function (r) { return r.vehicle_id === vid; });
    if (!recs.length) return '<p class="muted">No fuel recorded for this vehicle yet. Use the form above to record the first fill.</p>';
    var rows = F.sortRecords(F.filterRecords(recs, Object.assign({}, UI.hist)), UI.hist.sort);
    if (!rows.length) return '<p class="muted">No fills match these filters.</p>';
    return '<ul class="veh-cards">' + rows.map(function (r) { return recordRow(st, r); }).join('') + '</ul>';
  }

  function fuelForm(st, v, hid, rec) {
    var isNew = !rec, pre = isNew ? 'fuel-n-' : 'fuel-e-' + rec.id + '-';
    var fid = isNew ? 'form-fuel-new' : 'form-fuel-edit-' + rec.id;
    var kinds = kindsFor(v);
    var cur = rec ? rec.fuel_kind : (kinds.length === 1 ? kinds[0] : '');
    var date = rec ? (rec.local_date || '') : today();
    var time = rec ? (rec.local_time || '') : '';
    var canLink = isNew ? linkableOptions(st, cur) : '';
    var accountSel = isNew ? '<label class="field"><span>Paid from</span><select id="' + pre + 'account" name="account" required>' +
      '<option value="">Choose an account</option>' + (st.accounts || []).map(function (a) {
        return '<option value="' + esc(a.id) + '">' + esc(a.name) + ' (' + esc(a.currency) + ')</option>';
      }).join('') + '</select></label>' : '';
    var linkSel = isNew ? '<label class="field"><span>Expense</span><select id="' + pre + 'transaction" name="transaction">' +
      '<option value="">Create a new expense in household spending</option>' + canLink + '</select>' +
      '<small class="muted">Or link an expense that is already in the Transport fuel category and not yet linked.</small></label>' : '';
    var odoVal = rec && rec.odometer !== null && rec.odometer !== undefined ? t(rec.odometer) : '';
    var unitHint = cur ? F.unitFor(cur) : '';
    return '<form id="' + fid + '" data-fuel-form data-household="' + esc(hid) + '" data-vehicle="' + esc(v.id) + '"' + (rec ? ' data-record="' + esc(rec.id) + '"' : '') + ' novalidate>' +
      '<div class="veh-fields">' +
      '<label class="field"><span>Date</span><input id="' + pre + 'occurred_on" name="occurred_on" type="date" max="' + today() + '" value="' + esc(date) + '" required></label>' +
      '<label class="field"><span>Time</span><input id="' + pre + 'occurred_time" name="occurred_time" type="time" value="' + esc(time) + '"></label>' +
      '<label class="field"><span>Fuel</span><select id="' + pre + 'fuel_kind" name="fuel_kind" data-fuel-live required>' +
        '<option value="">Choose</option>' + kinds.map(function (k) {
          return '<option value="' + k + '"' + (cur === k ? ' selected' : '') + '>' + esc(F.kindLabel(k)) + ' (' + F.unitFor(k) + ')</option>';
        }).join('') + '</select></label>' +
      '<label class="field"><span>Quantity <span class="muted" id="' + pre + 'unit">' + esc(unitHint) + '</span></span><input id="' + pre + 'quantity" name="quantity" inputmode="decimal" value="' + esc(rec ? rec.quantity : '') + '" required></label>' +
      '<label class="field"><span>Price per unit</span><input id="' + pre + 'unit_price" name="unit_price" inputmode="decimal" value="' + esc(rec ? rec.unit_price : '') + '" required></label>' +
      '<label class="field"><span>Total paid</span><input id="' + pre + 'total_amount" name="total_amount" inputmode="decimal" value="' + esc(rec ? rec.total_amount : '') + '" required></label>' +
      '<p class="field live-total" aria-live="polite"><span>Total as you type</span><strong id="fl-total-' + esc(fid) + '">—</strong></p>' +
      '<label class="field"><span>Odometer (km)</span><input id="' + pre + 'odometer" name="odometer" inputmode="numeric" value="' + esc(odoVal) + '" data-fuel-live></label>' +
      '<label class="field"><span>Full tank?</span><select id="' + pre + 'is_full" name="is_full" required>' +
        '<option value="true"' + (!rec || rec.is_full ? ' selected' : '') + '>Yes, filled to the top</option>' +
        '<option value="false"' + (rec && !rec.is_full ? ' selected' : '') + '>No, partial fill</option></select></label>' +
      '<label class="field check"><input id="' + pre + 'starts_new_odometer" name="starts_new_odometer" type="checkbox" value="true"' + (rec && rec.starts_new_odometer ? ' checked' : '') + '><span>This reading starts a new odometer series (replaced or reset odometer)</span></label>' +
      '<label class="field"><span>Station</span><input id="' + pre + 'station_name" name="station_name" maxlength="80" value="' + esc(rec ? rec.station_name : '') + '"></label>' +
      '<label class="field"><span>Location</span><input id="' + pre + 'location" name="location" maxlength="120" value="' + esc(rec ? rec.location : '') + '"></label>' +
      '<label class="field"><span>Payment</span><select id="' + pre + 'payment_method" name="payment_method"><option value="">Not recorded</option>' +
        Object.keys(V.PAYMENTS).map(function (k) { return '<option value="' + k + '"' + (rec && rec.payment_method === k ? ' selected' : '') + '>' + esc(V.PAYMENTS[k]) + '</option>'; }).join('') + '</select></label>' +
      accountSel + linkSel +
      '<label class="field wide"><span>Notes</span><input id="' + pre + 'notes" name="notes" maxlength="500" value="' + esc(rec ? rec.notes : '') + '"></label>' +
      '</div>' +
      '<p class="fuel-warn" id="fl-warn-' + esc(fid) + '" role="status" aria-live="polite"></p>' +
      '<div class="row-wrap mt12"><button class="btn btn-primary btn-small" type="submit">' + (isNew ? 'Save fuel purchase' : 'Save changes') + '</button></div>' +
      '</form>';
  }

  function linkableOptions(st, kind) {
    var linked = {};
    st.fuelRecords.forEach(function (r) { linked[r.transaction_id] = true; });
    st.links.forEach(function (l) { if (!l.archived) linked[l.transaction_id] = true; });
    st.records.forEach(function (r) { if (r.transaction_id && !r.archived) linked[r.transaction_id] = true; });
    return st.transactions.filter(function (x) {
      return st.fuelCategoryKinds[x.category_id] && !linked[x.id];
    }).map(function (x) {
      return '<option value="' + esc(x.id) + '"' + '>' + esc(x.occurred_on) + ' · ' + esc(x.merchant || x.description || 'Expense') + ' · ' + esc(x.currency) + ' ' + V.fromCents(V.toCents(x.amount)) + ' (' + esc(F.kindLabel(st.fuelCategoryKinds[x.category_id])) + ')</option>';
    }).join('');
  }

  S.fuelPanel = function (st, v, hid) {
    var recs = st.fuelRecords.filter(function (r) { return r.vehicle_id === v.id; });
    var ints = st.fuelIntervals[v.id] || [];
    var active = recs.filter(function (r) { return !r.archived; });
    var latest = F.sortRecords(active, 'date_desc')[0] || null;
    var ctxTxt = v.current_odometer !== null && v.current_odometer !== undefined ? esc(v.current_odometer) + ' ' + esc(v.odometer_unit) : 'Not recorded';
    var summaries = summariesFor(ints);
    var rows = summaries.length ? summaries.map(function (x) {
      return '<dt>' + esc(F.kindLabel(x.kind)) + ' mileage</dt><dd>' + summaryText(x.s) + '</dd>';
    }).join('') : '<dt>Mileage</dt><dd>' + summaryText({ complete: false }) + '</dd>';
    return '<section class="veh-section"><h2>Fuel summary</h2><dl class="veh-facts">' +
      '<dt>Latest odometer</dt><dd>' + ctxTxt + '</dd>' +
      '<dt>Fuel spend</dt><dd>' + fxSpend(F.spendByCurrency(active)) + '</dd>' +
      '<dt>Last fill</dt><dd>' + (latest ? esc(latest.local_date) + ' · ' + esc(F.kindLabel(latest.fuel_kind)) : 'None yet') + '</dd>' + rows +
      '</dl><p class="muted small">Mileage counts full-tank to full-tank intervals only. Partial fills are added to the next full tank. Figures from incomplete intervals are never shown as measured.</p></section>' +
      '<section class="veh-section"><details><summary>Record a fill</summary>' +
        (v.archived ? '<p class="muted">This vehicle is archived. Restore it before recording fuel.</p>' : fuelForm(Object.assign({}, st, { hid: hid }), v, hid, null)) +
      '</details></section>' +
      '<section class="veh-section"><h2>Fuel history</h2>' +
        '<div class="veh-filters">' +
          '<label class="field"><span>Search</span><input type="search" data-fuel-search data-scope="hist" data-vid="' + esc(v.id) + '" value="' + esc(UI.hist.q) + '" placeholder="Station, place or notes"></label>' +
          '<label class="field"><span>Fuel</span><select data-fuel-filter data-scope="hist" data-filter="kind" data-vid="' + esc(v.id) + '"><option value="">All fuel</option>' +
            kindsFor(v).map(function (k) { return '<option value="' + k + '"' + (UI.hist.kind === k ? ' selected' : '') + '>' + esc(F.kindLabel(k)) + '</option>'; }).join('') + '</select></label>' +
          '<label class="field"><span>From</span><input type="date" data-fuel-filter data-scope="hist" data-filter="from" data-vid="' + esc(v.id) + '" value="' + esc(UI.hist.from) + '"></label>' +
          '<label class="field"><span>To</span><input type="date" data-fuel-filter data-scope="hist" data-filter="to" data-vid="' + esc(v.id) + '" value="' + esc(UI.hist.to) + '"></label>' +
          '<label class="field"><span>Station</span><input type="search" data-fuel-search data-scope="hist" data-filter="station" data-vid="' + esc(v.id) + '" value="' + esc(UI.hist.station) + '"></label>' +
          '<label class="field"><span>Sort</span><select data-fuel-filter data-scope="hist" data-filter="sort" data-vid="' + esc(v.id) + '">' + SORT_KEYS.map(function (k) {
            return '<option value="' + k + '"' + (UI.hist.sort === k ? ' selected' : '') + '>' + esc(F.SORTS[k]) + '</option>';
          }).join('') + '</select></label>' +
          '<label class="field check"><input type="checkbox" data-fuel-filter data-scope="hist" data-filter="archived" data-vid="' + esc(v.id) + '"' + (UI.hist.archived ? ' checked' : '') + '><span>Show archived</span></label>' +
        '</div>' +
        '<div id="fuel-results-hist">' + histResults(Object.assign({}, st, { hid: hid }), v.id) + '</div>' +
      '</section>' +
      '<section class="veh-section"><h2>Mileage intervals</h2><p class="muted small">Measured intervals are actual mileage. Incomplete or invalid intervals are listed so nothing is hidden.</p>' +
        intervalTable(ints) + '</section>';
  };

  /* ---------- household page ---------- */
  function sparkline(prices) {
    if (prices.length < 2) return '<p class="muted small">At least two fills are needed to draw a price line.</p>';
    var min = Math.min.apply(null, prices.map(function (p) { return p.unit_price; }));
    var max = Math.max.apply(null, prices.map(function (p) { return p.unit_price; }));
    var span = max - min || 1, W = 300, H = 60;
    var pts = prices.map(function (p, i) {
      return (i * W / (prices.length - 1)).toFixed(1) + ',' + (H - 6 - (p.unit_price - min) / span * (H - 12)).toFixed(1);
    }).join(' ');
    return '<svg class="fuel-spark" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Price per unit over time, from ' + esc(min) + ' to ' + esc(max) + '"><polyline fill="none" stroke="currentColor" stroke-width="2" points="' + pts + '"/></svg>' +
      '<p class="muted small">Lowest ' + esc(min) + ' · highest ' + esc(max) + ' per unit, across ' + prices.length + ' fills.</p>';
  }
  function priceResults(st) {
    var f = Object.assign({}, UI.price);
    var rows = F.priceHistory(st.fuelRecords, Object.assign({}, f, { archived: false }));
    if (!st.fuelRecords.length) return '<p class="muted">No fuel recorded in this household yet. Record a fill from a vehicle’s Fuel tab to see prices here.</p>';
    if (!rows.length) return '<p class="muted">No fills match these filters.</p>';
    var recent = rows.slice(-30);
    return sparkline(recent) + '<div class="veh-table-wrap"><table class="veh-table"><thead><tr><th scope="col">Date</th><th scope="col">Vehicle</th><th scope="col">Fuel</th><th scope="col">Per unit</th><th scope="col">Station</th></tr></thead><tbody>' +
      recent.slice().reverse().map(function (p) {
        var vn = vehicleById(st, p.vehicle_id);
        return '<tr><td>' + esc(p.date) + '</td><td>' + esc(vn ? vn.name : '—') + '</td><td>' + esc(F.kindLabel(p.kind)) + '</td><td>' + esc(p.currency) + ' ' + esc(p.unit_price) + '</td><td>' + esc(p.station || '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  var RESULTS = {
    hist: function (st, vid) { return histResults(st, vid); },
    price: function (st) { return priceResults(st); }
  };

  S.cloudFuel = function (ctx) {
    var hid = ctx.id, st = Y.ensureVehicles(hid);
    if (!st.ready) return '<p class="muted" role="status">Loading fuel and mileage…</p>';
    if (st.error) return '<p class="error">' + esc(st.error) + '</p>';
    var now = today(), month = now.slice(0, 7);
    var vehicles = st.vehicles.filter(function (v) { return !v.archived; });
    var allRecs = st.fuelRecords;
    var allInts = [];
    vehicles.forEach(function (v) { allInts = allInts.concat((st.fuelIntervals[v.id] || []).map(function (r) { return Object.assign({ vehicle_id: v.id }, r); })); });
    var monthly = F.monthly(allRecs, allInts);
    var thisMonth = monthly.filter(function (m) { return m.month === month; });
    var monthSpend = thisMonth.map(function (m) { return m.currency + ' ' + V.fromCents(m.spendCents); }).join(' · ') || 'Nothing this month';
    var monthDist = thisMonth.reduce(function (a, m) { return a + m.distance; }, 0);

    var header = '<p class="small"><a href="#/cloud/household/' + esc(hid) + '/vehicles">← Vehicles and maintenance</a></p>' +
      '<h1 class="display">Fuel and mileage</h1><p class="lede">Fuel is recorded per vehicle. Mileage uses full-tank to full-tank intervals only.</p>';
    if (!allRecs.length) {
      return header + '<p class="muted">No fuel recorded yet. Open a vehicle, choose <strong>Fuel</strong>, and record the first fill.</p>';
    }
    var cards = '<div class="veh-cards">' +
      '<div class="veh-card"><strong>Spend this month</strong><p>' + esc(monthSpend) + '</p></div>' +
      '<div class="veh-card"><strong>Distance this month</strong><p>' + (monthDist ? esc(monthDist) + ' km (measured)' : 'No measured distance this month') + '</p></div>' +
      '</div>';

    var vrows = vehicles.filter(function (v) { return allRecs.some(function (r) { return r.vehicle_id === v.id && !r.archived; }); }).map(function (v) {
      var ints = st.fuelIntervals[v.id] || [];
      var recs = allRecs.filter(function (r) { return r.vehicle_id === v.id && !r.archived; });
      var last = F.sortRecords(recs, 'date_desc')[0];
      var fuelSpend = F.spendByCurrency(recs);
      var maint = V.sumByCurrency(st.totals.filter(function (x) { return x.vehicle_id === v.id && x.source === 'maintenance'; }), 'total');
      var reminder = V.openReminders(st.reminders, v.id, { today: now, odometer: v.current_odometer })[0];
      var nextRem = reminder ? esc(reminder.reminder.title) + ' · ' + (reminder.days !== null ? (reminder.days < 0 ? Math.abs(reminder.days) + ' days overdue' : 'due in ' + reminder.days + ' days') : '') +
        (reminder.km !== null ? (reminder.km <= 0 ? ' · overdue by ' + Math.abs(reminder.km) + ' km' : ' · ' + reminder.km + ' km left') : '') : 'No open reminder';
      return '<li class="veh-row"><div><strong><a href="#/cloud/household/' + esc(hid) + '/vehicles/' + esc(v.id) + '/fuel">' + esc(v.name) + '</a></strong>' +
        '<span class="muted small">Last fill ' + esc(last ? last.local_date : '—') + (last && last.odometer !== null && last.odometer !== undefined ? ' at ' + esc(last.odometer) + ' km' : '') + '</span></div>' +
        '<div class="small">Fuel ' + fxSpend(fuelSpend) + ' · maintenance ' + esc(F.spendText(maint) || 'nothing recorded') + '</div>' +
        '<div class="small">' + summariesFor(ints).map(function (x) { return esc(F.kindLabel(x.kind)) + ': ' + summaryText(x.s); }).join('<br>') + '</div>' +
        '<div class="small">Next reminder: ' + nextRem + '</div></li>';
    }).join('');

    var monthlyTable = monthly.length ? '<div class="veh-table-wrap"><table class="veh-table"><thead><tr><th scope="col">Month</th><th scope="col">Fuel spend</th><th scope="col">Measured distance</th></tr></thead><tbody>' +
      monthly.slice().reverse().map(function (m) {
        return '<tr><td>' + esc(F.monthLabel(m.month)) + '</td><td>' + esc(m.currency) + ' ' + V.fromCents(m.spendCents) + '</td><td>' + (m.distance ? esc(m.distance) + ' km' : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="muted">No months to show yet.</p>';

    var vOpts = '<option value="">All vehicles</option>' + vehicles.map(function (v) {
      return '<option value="' + esc(v.id) + '"' + (UI.price.vehicle === v.id ? ' selected' : '') + '>' + esc(v.name) + '</option>';
    }).join('');
    var priceFilters = '<div class="veh-filters">' +
      '<label class="field"><span>Vehicle</span><select data-fuel-filter data-scope="price" data-filter="vehicle">' + vOpts + '</select></label>' +
      '<label class="field"><span>Fuel</span><select data-fuel-filter data-scope="price" data-filter="kind"><option value="">All fuel</option>' +
        Object.keys(F.KINDS).map(function (k) { return '<option value="' + k + '"' + (UI.price.kind === k ? ' selected' : '') + '>' + esc(F.KINDS[k].label) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>From</span><input type="date" data-fuel-filter data-scope="price" data-filter="from" value="' + esc(UI.price.from) + '"></label>' +
      '<label class="field"><span>To</span><input type="date" data-fuel-filter data-scope="price" data-filter="to" value="' + esc(UI.price.to) + '"></label>' +
      '<label class="field"><span>Station</span><input type="search" data-fuel-search data-scope="price" data-filter="station" value="' + esc(UI.price.station) + '"></label>' +
      '</div>';

    return header + cards +
      '<section class="veh-section"><h2>Vehicles with fuel</h2>' + (vrows ? '<ul class="veh-cards">' + vrows + '</ul>' : '<p class="muted">No active vehicle has fuel recorded.</p>') + '</section>' +
      '<section class="veh-section"><h2>Monthly spend and distance</h2>' + monthlyTable + '</section>' +
      '<section class="veh-section"><h2>Price trend</h2>' + priceFilters + '<div id="fuel-results-price">' + priceResults(st) + '</div></section>';
  };

  /* ---------- data: fuel records, intervals and categories, loaded with the vehicles ---------- */
  Y.fuelLoad = function (hid, st) {
    var q = 'household_id=eq.' + encodeURIComponent(hid), tz = st.household && st.household.timezone;
    st.fuelRecords = []; st.fuelIntervals = {}; st.fuelHistory = {}; st.fuelCategoryKinds = {};
    return Promise.all([
      Y.cloud.select('fuel_records?select=*&' + q + '&order=occurred_at.desc'),
      Y.cloud.select('fuel_record_history?select=fuel_record_id&' + q),
      Y.cloud.select('categories?select=id,name&is_system=eq.true&name=in.(Petrol,Diesel,CNG,EV%20Charging)')
    ]).then(function (r) {
      st.fuelRecords = (r[0] || []).map(function (rec) {
        var p = F.localParts(rec.occurred_at, tz);
        return Object.assign({}, rec, { local_date: p.date, local_time: p.time, local_stamp: p.date + 'T' + p.time });
      });
      (r[1] || []).forEach(function (h) { st.fuelHistory[h.fuel_record_id] = (st.fuelHistory[h.fuel_record_id] || 0) + 1; });
      var names = { Petrol: 'petrol', Diesel: 'diesel', CNG: 'cng', 'EV Charging': 'electric' };
      (r[2] || []).forEach(function (c) { if (names[c.name]) st.fuelCategoryKinds[c.id] = names[c.name]; });
      return Promise.all(st.vehicles.filter(function (v) { return !v.archived; }).map(function (v) {
        return Y.cloud.rpc('vehicle_fuel_intervals', { p_household: hid, p_vehicle: v.id }).then(function (rows) {
          st.fuelIntervals[v.id] = (rows || []).map(function (x) {
            return Object.assign({}, x, {
              start_local_date: x.start_on ? F.localParts(x.start_on, tz).date : '',
              end_local_date: x.end_on ? F.localParts(x.end_on, tz).date : ''
            });
          });
        }, function () { st.fuelIntervals[v.id] = []; });
      }));
    }, function () { /* fuel is optional for loading the vehicles; the Fuel tab shows an empty state */ });
  };

  /* ---------- live feedback while typing: total, unit, warnings. Never blocks saving. ---------- */
  Y.fuelLive = function (form) {
    var st = Y.vehicleState, vid = form.getAttribute('data-vehicle'), rid = form.getAttribute('data-record');
    if (!st || !st.ready) return;
    var v = vehicleById(st, vid);
    if (!v) return;
    var vals = fuelFormValues(form);
    var unitEl = form.querySelector('[id$="unit"]');
    if (unitEl && vals.fuel_kind) unitEl.textContent = F.unitFor(vals.fuel_kind);
    var tot = document.getElementById('fl-total-' + form.id);
    var live = F.liveTotal(vals.quantity, vals.unit_price);
    if (tot) tot.textContent = live ? '≈ ' + live : '—';
    var warnEl = document.getElementById('fl-warn-' + form.id);
    if (warnEl) {
      var before = (vals.occurred_on || '') + 'T' + (vals.occurred_time || '23:59');
      var prev = F.previousReading(st.fuelRecords, v.id, before);
      var w = F.odometerWarning(vals.odometer, prev, vals.starts_new_odometer === 'true');
      warnEl.textContent = w ? w.text : (prev && vals.odometer === '' ? 'Last reading: ' + prev.odometer + ' km on ' + prev.local_date : '');
    }
  };

  /* ---------- filters (typing re-renders only the results) ---------- */
  Y.fuelSearch = function (el) {
    var scope = el.getAttribute('data-scope'), st = Y.vehicleState;
    if (!UI[scope] || !st || !st.ready) return;
    var name = el.getAttribute('data-filter') || 'q';
    UI[scope][name] = el.type === 'checkbox' ? el.checked : el.value;
    var vid = el.getAttribute('data-vid');
    var box = document.getElementById('fuel-results-' + scope);
    if (box) box.innerHTML = RESULTS[scope](Object.assign({}, st, { hid: st.hid }), vid);
  };

  /* ---------- actions and submissions ---------- */
  Y.fuelAction = function (name, el) {
    if (name !== 'fuel-archive') return;
    var id = el.getAttribute('data-id'), on = el.getAttribute('data-archive') === 'true';
    Y.cloud.rpc('set_fuel_record_archived', { p_record: id, p_archived: on }).then(function () {
      reloadVehicles();
    }, function (err) { Y.flash(err.message); });
  };

  /* A checkbox's value is always "true", so its state is read from `checked`. */
  function fuelFormValues(form) {
    var o = fxValues(form, ['occurred_on', 'occurred_time', 'fuel_kind', 'quantity', 'unit_price', 'total_amount', 'odometer', 'is_full', 'station_name', 'location', 'payment_method', 'notes']);
    var box = form.querySelector('input[name="starts_new_odometer"]');
    o.starts_new_odometer = box && box.checked ? 'true' : 'false';
    return o;
  }

  Y.submitFuel = function (form, message, setError) {
    var st = Y.vehicleState, vid = form.getAttribute('data-vehicle'), hid = form.getAttribute('data-household'), rid = form.getAttribute('data-record');
    var isNew = form.id === 'form-fuel-new', pre = isNew ? 'fuel-n-' : 'fuel-e-' + rid + '-';
    var vals = fuelFormValues(form);
    var v = st ? vehicleById(st, vid) : null;
    if (!v) return message(form, 'error', 'That vehicle could not be found. Reload the page and try again.'), null;
    var res = F.entryDetails(vals, { today: today(), vehicleFuel: v.fuel_type });
    if (res.error) return fxShow(form, setError, pre + res.error.field, res.error.text), null;

    var fn, args;
    if (isNew) {
      var acc = fxValues(form, ['account', 'transaction']);
      if (!acc.transaction && !acc.account) return fxShow(form, setError, 'fuel-n-account', 'Choose the account it was paid from.'), null;
      var fp = JSON.stringify(res.details) + '|' + acc.account + '|' + acc.transaction;
      if (keyState.fp !== fp) keyState = { fp: fp, key: newKey() };
      fn = 'add_fuel_record';
      args = { p_vehicle: vid, p_account: acc.transaction ? null : acc.account, p_transaction: acc.transaction || null, p_details: res.details, p_client_key: keyState.key };
    } else {
      fn = 'update_fuel_record';
      args = { p_record: rid, p_details: res.details };
    }
    fxBusy(form, true);
    return Y.cloud.rpc(fn, args).then(function () {
      keyState = { fp: '', key: '' };
      reloadVehicles();
    }, function (err) { fxBusy(form, false); message(form, 'error', err.message); });
  };
})();
