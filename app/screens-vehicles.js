/* YUMNAN vehicle screens: the vehicle list, the vehicle detail with its tabs, and the forms for vehicles,
   service records, documents, reminders and linked expenses. Everything is read and written through Supabase
   (RLS and security-definer functions). Totals come from the database, never from the browser. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, V = Y.vehicles;
  var S = (Y.screens = Y.screens || {});

  var TABS = [['overview', 'Overview'], ['fuel', 'Fuel'], ['maintenance', 'Maintenance history'], ['documents', 'Documents'], ['reminders', 'Reminders'], ['expenses', 'Expenses']];
  var TAB_KEYS = TABS.map(function (t) { return t[0]; });
  /* Search and filter choices survive re-rendering, so typing never loses what someone has entered. */
  var UI = { list: { q: '', status: 'active' }, maint: { q: '', category: '' }, docs: { q: '' }, rem: { q: '', status: '' } };
  var keyState = { fp: '', key: '' };

  function t(x) { return x === null || x === undefined ? '' : String(x); }
  function esc(x) { return E(t(x)); }
  function today() { return V.isoDate(new Date()); }
  function ctxFor(vehicle) { return { today: today(), odometer: vehicle ? vehicle.current_odometer : null }; }
  function keysOf(spec) { return spec.map(function (s) { return s.key; }); }
  function busy(form, on) {
    var b = form.querySelector('button[type="submit"]');
    if (b) { b.disabled = on; b.setAttribute('aria-busy', String(on)); }
  }
  function fld(form, n) { return form.elements && form.elements.namedItem ? form.elements.namedItem(n) : form[n]; }
  function valuesOf(form, keys) {
    var o = {};
    keys.forEach(function (k) { var el = fld(form, k); o[k] = el ? el.value : ''; });
    return o;
  }
  function newKey() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = new Uint8Array(16); window.crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function moneyText(amount, cur) {
    var c = V.toCents(amount);
    return isNaN(c) || t(amount) === '' ? '—' : esc(cur) + ' ' + V.fromCents(c);
  }
  function label(map, key) { return map[key] ? esc(map[key]) : '—'; }
  function badge(status) {
    return '<span class="veh-badge is-' + esc(status) + '">' + esc(V.STATUS_LABEL[status]) + '</span>';
  }
  function show(form, setError, id, text) {
    var el = form.querySelector('#' + id);
    if (el) {
      var d = el.closest('details');
      while (d) { d.open = true; d = d.parentElement ? d.parentElement.closest('details') : null; }
    }
    setError(form, id, text);
  }

  /* ---------- data: one load per household, reloaded after every change ---------- */
  function loadAll(hid) {
    var q = 'household_id=eq.' + encodeURIComponent(hid);
    var st = Y.vehicleState = { hid: hid, loading: true, ready: false, error: '', household: null, accounts: [], vehicles: [], documents: [], records: [], reminders: [], links: [], transactions: [], totals: [], maintCategoryId: null };
    Promise.all([
      Y.cloud.select('households?select=id,name,master_currency,timezone&id=eq.' + encodeURIComponent(hid)),
      Y.cloud.select('accounts?select=id,name,currency,archived&' + q + '&order=created_at.asc'),
      Y.cloud.select('vehicles?select=*&' + q + '&order=created_at.asc'),
      Y.cloud.select('vehicle_documents?select=*&' + q + '&order=created_at.desc'),
      Y.cloud.select('maintenance_records?select=*&' + q + '&order=service_on.desc,created_at.desc'),
      Y.cloud.select('service_reminders?select=*&' + q + '&order=created_at.asc'),
      Y.cloud.select('vehicle_expenses?select=*&' + q + '&order=created_at.desc'),
      Y.cloud.select('transactions?select=id,kind,amount,currency,occurred_on,merchant,description,account_id,category_id&' + q + '&kind=eq.expense&order=occurred_on.desc,created_at.desc&limit=300'),
      Y.cloud.select('categories?select=id,name&is_system=eq.true&name=eq.Vehicle%20Maintenance'),
      Y.cloud.rpc('vehicle_cost_totals', { p_household: hid }).catch(function () { return []; })
    ]).then(function (r) {
      st.household = (r[0] || [])[0] || null;
      st.accounts = (r[1] || []).filter(function (a) { return !a.archived; });
      st.vehicles = r[2] || []; st.documents = r[3] || []; st.records = r[4] || [];
      st.reminders = r[5] || []; st.links = r[6] || []; st.transactions = r[7] || [];
      st.maintCategoryId = (r[8] || [])[0] ? r[8][0].id : null;
      st.totals = r[9] || [];
    }, function (err) {
      st.error = (err && err.message) || 'Could not load the vehicles for this household.';
    }).then(function () { return Y.fuelLoad(hid, st); }).then(function () { st.loading = false; st.ready = true; Y.route(); });
  }
  function ensure(hid) {
    var st = Y.vehicleState;
    if (!st || st.hid !== hid) { loadAll(hid); st = Y.vehicleState; }
    return st;
  }
  /* Called after every change, so the next draw reloads the household from the database. */
  function resetVehicles() { Y.vehicleState = null; }
  Y.ensureVehicles = ensure;
  function vehicleById(st, id) { return st.vehicles.filter(function (v) { return v.id === id; })[0] || null; }
  function linkedTransactionIds(st) {
    var ids = {};
    st.links.forEach(function (l) { if (!l.archived) ids[l.transaction_id] = true; });
    st.records.forEach(function (r) { if (r.transaction_id && !r.archived) ids[r.transaction_id] = true; });
    return ids;
  }
  function txById(st, id) { return st.transactions.filter(function (x) { return x.id === id; })[0] || null; }
  function txLabel(tx) {
    return esc(tx.occurred_on) + ' · ' + esc(tx.merchant || tx.description || 'Expense') + ' · ' + esc(tx.currency) + ' ' + V.fromCents(V.toCents(tx.amount));
  }

  function loading() { return '<p class="muted" role="status">Loading vehicles…</p>'; }
  function failed(message, hid) {
    return '<div class="notice is-warning" role="alert"><p>' + esc(message) + '</p></div>' +
      '<p class="mt12"><a href="#/cloud/household/' + esc(hid) + '">Back to household money</a></p>';
  }

  /* ---------- field rendering ---------- */
  var BASIC = ['name', 'vehicle_type', 'registration_number', 'fuel_type', 'odometer_unit', 'current_odometer'];
  var TECHNICAL = ['manufacturer', 'model', 'variant', 'manufacture_year', 'transmission', 'engine_cc', 'battery_kwh'];
  var FINANCE = ['purchase_date', 'purchase_price', 'purchase_condition', 'ownership', 'loan_provider', 'loan_outstanding', 'loan_emi'];
  var DATES = ['insurance_provider', 'insurance_policy', 'insurance_expires', 'registration_expires', 'puc_expires', 'warranty_expires', 'extended_warranty', 'notes'];
  function specByKey(spec, key) { return spec.filter(function (s) { return s.key === key; })[0]; }

  function fieldHtml(spec, prefix, value, placeholder) {
    var id = prefix + spec.key, val = t(value);
    var req = spec.required ? ' required' : '';
    var head = '<label for="' + esc(id) + '">' + esc(spec.label) + (spec.required ? ' (required)' : '') + '</label>';
    var input;
    if (spec.choices) {
      input = '<select class="input" id="' + esc(id) + '" name="' + esc(spec.key) + '"' + req + '><option value="">' + esc(placeholder || (spec.required ? 'Choose…' : 'Not recorded')) + '</option>' +
        Object.keys(spec.choices).map(function (k) { return '<option value="' + esc(k) + '"' + (k === val ? ' selected' : '') + '>' + esc(spec.choices[k]) + '</option>'; }).join('') + '</select>';
    } else if (spec.kind === 'date') {
      input = '<input class="input" id="' + esc(id) + '" name="' + esc(spec.key) + '" type="date" value="' + esc(val) + '"' + req + '>';
    } else if (spec.kind === 'int' || spec.kind === 'money' || spec.kind === 'decimal') {
      input = '<input class="input" id="' + esc(id) + '" name="' + esc(spec.key) + '" inputmode="decimal" value="' + esc(val) + '" placeholder="' + esc(placeholder || '') + '"' + req + '>';
    } else {
      input = '<input class="input" id="' + esc(id) + '" name="' + esc(spec.key) + '" maxlength="' + (spec.max || 20) + '" value="' + esc(val) + '"' + req + '>';
    }
    return '<div class="field">' + head + input + '</div>';
  }
  /* Progressive disclosure: the basics are open, the rest sit in closed sections. */
  /* groups[0] is always visible; each later group sits in a closed section with its own title in `titles`. */
  function groupedFields(spec, groups, prefix, values, titles) {
    function fieldsOf(list) { return list.map(function (k) { return fieldHtml(specByKey(spec, k), prefix, values[k]); }).join(''); }
    return '<div class="veh-fields">' + fieldsOf(groups[0]) + '</div>' +
      groups.slice(1).map(function (list, i) {
        return '<details class="veh-section"><summary>' + esc(titles[i]) + '</summary><div class="veh-fields">' + fieldsOf(list) + '</div></details>';
      }).join('');
  }
  var VEHICLE_GROUPS = [BASIC, TECHNICAL, FINANCE, DATES];
  var VEHICLE_TITLES = ['Technical details', 'Ownership and finance', 'Insurance, dates and notes'];

  function vehicleFormHtml(hid, values, id, prefix, submitText, vehicleId) {
    return '<form id="' + id + '" data-household="' + esc(hid) + '"' + (vehicleId ? ' data-vehicle="' + esc(vehicleId) + '"' : '') + ' novalidate>' +
      groupedFields(V.SPECS.vehicle, VEHICLE_GROUPS, prefix, values, VEHICLE_TITLES) +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">' + esc(submitText) + '</button></form>';
  }

  /* ---------- list page ---------- */
  function summaryHtml(st) {
    var t0 = today();
    var active = st.vehicles.filter(function (v) { return !v.archived; });
    var services = [];
    active.forEach(function (v) {
      V.openReminders(st.reminders, v.id, ctxFor(v)).slice(0, 1).forEach(function (item) { services.push({ vehicle: v, item: item }); });
    });
    services = services.filter(function (x) { return x.item.status !== 'upcoming'; });
    var expiries = [];
    active.forEach(function (v) {
      V.expiriesFor(v, t0).forEach(function (e) { if (e.status !== 'upcoming') expiries.push({ vehicle: v, e: e }); });
    });
    var maint = V.totalsText(V.sumByCurrency(st.totals.filter(function (x) { return x.source === 'maintenance'; }), 'total'));
    var linked = V.totalsText(V.sumByCurrency(st.totals.filter(function (x) { return x.source === 'linked'; }), 'total'));
    return '<section class="card mt12"><h2 class="h-card-title">Needs attention</h2>' +
      (services.length ? '<ul class="list-plain">' + services.map(function (x) {
        return '<li>' + esc(x.vehicle.name) + ' · ' + esc(x.item.reminder.title) + ' ' + badge(x.item.status) + '</li>';
      }).join('') + '</ul>' : '<p class="muted">No service is due or overdue.</p>') +
      (expiries.length ? '<ul class="list-plain mt8">' + expiries.map(function (x) {
        return '<li>' + esc(x.vehicle.name) + ' · ' + esc(x.e.label) + ' ' + esc(x.e.date) + ' ' + badge(x.e.status) + '</li>';
      }).join('') + '</ul>' : '') + '</section>' +
      '<section class="card mt12"><h2 class="h-card-title">Lifetime costs</h2>' +
      '<p class="small">Maintenance: ' + (maint ? esc(maint) : 'nothing recorded yet') + '</p>' +
      '<p class="small">Linked vehicle expenses: ' + (linked ? esc(linked) : 'nothing linked yet') + '</p>' +
      '<p class="small muted">Expenses are recorded once, as transactions. Vehicle totals only read them.</p></section>';
  }
  function vehicleCards(st, rows) {
    if (!rows.length) {
      return '<p class="muted">' + (st.vehicles.length ? 'No vehicles match these choices.' : 'No vehicles yet. Add your first vehicle to start its maintenance history.') + '</p>';
    }
    return '<ul class="list-plain veh-cards">' + rows.map(function (v) {
      var next = V.openReminders(st.reminders, v.id, ctxFor(v))[0];
      var cost = V.costSummary(st.totals, v.id);
      return '<li class="card mt12"><h3 class="h-card-title"><a href="#/cloud/household/' + esc(st.hid) + '/vehicles/' + esc(v.id) + '/overview">' + esc(v.name) + '</a></h3>' +
        '<p class="small muted">' + esc(V.VEHICLE_TYPES[v.vehicle_type]) + (v.registration_number ? ' · ' + esc(v.registration_number) : '') + (v.archived ? ' · archived' : '') + '</p>' +
        '<p class="small mt8">' + (next ? 'Next: ' + esc(next.reminder.title) + ' ' + badge(next.status) : 'No open reminders') + '</p>' +
        (cost.maintenance ? '<p class="small mt8">Maintenance so far: ' + esc(cost.maintenance) + '</p>' : '') + '</li>';
    }).join('') + '</ul>';
  }

  S.cloudVehicles = function (ctx) {
    var hid = ctx.id, st = ensure(hid);
    if (!st.ready) return loading();
    if (st.error) return failed(st.error, hid);
    var u = UI.list;
    return '<p class="small"><a href="#/cloud/household/' + esc(hid) + '">← Household money</a></p>' +
      '<h1 class="display">Vehicles</h1>' +
      '<p class="lede">' + esc(st.household ? st.household.name : 'Your household') + ' · ' + st.vehicles.filter(function (v) { return !v.archived; }).length + ' active</p>' +
      summaryHtml(st) +
      '<p class="row-wrap mt12"><a class="btn btn-primary btn-small" href="#/cloud/household/' + esc(hid) + '/vehicles/new">Add a vehicle</a></p>' +
      '<div class="veh-filters mt12">' +
      '<div class="field"><label for="veh-search-list">Search vehicles</label><input class="input" id="veh-search-list" type="search" data-veh-search data-scope="list" autocomplete="off" value="' + esc(u.q) + '" placeholder="Name, number plate or make"></div>' +
      '<div class="field"><label for="veh-status-list">Show</label><select class="input" id="veh-status-list" data-veh-filter data-scope="list" data-filter="status">' +
        [['active', 'Active'], ['archived', 'Archived'], ['all', 'All']].map(function (o) { return '<option value="' + o[0] + '"' + (u.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select></div></div>' +
      '<div id="veh-results-list" aria-live="polite">' + vehicleCards(st, V.filterVehicles(st.vehicles, { q: u.q, status: u.status })) + '</div>' +
      '<p class="mt18"><a href="#/cloud/household/' + esc(hid) + '">Back to household money</a></p>';
  };

  S.cloudVehicleNew = function (ctx) {
    var hid = ctx.id, st = ensure(hid);
    if (!st.ready) return loading();
    if (st.error) return failed(st.error, hid);
    return '<p class="small"><a href="#/cloud/household/' + esc(hid) + '/vehicles">← Vehicles</a></p>' +
      '<h1 class="display">Add a vehicle</h1>' +
      '<p class="lede">Only the name and type are needed. Add the rest when it helps.</p>' +
      '<section class="card mt12">' + vehicleFormHtml(hid, {}, 'form-veh-new', 'veh-n-', 'Save vehicle') + '</section>' +
      '<p class="mt18"><a href="#/cloud/household/' + esc(hid) + '/vehicles">Back to vehicles</a></p>';
  };

  /* ---------- vehicle detail ---------- */
  function factRow(name, value) { return '<div><dt>' + esc(name) + '</dt><dd>' + value + '</dd></div>'; }
  function overviewPanel(st, v, hid) {
    var t0 = today();
    var cost = V.costSummary(st.totals, v.id);
    var expiries = V.expiriesFor(v, t0);
    var next = V.openReminders(st.reminders, v.id, ctxFor(v))[0];
    var make = [v.manufacturer, v.model, v.variant].filter(Boolean).join(' ');
    var facts = [
      factRow('Odometer', esc(t(v.current_odometer)) + ' ' + esc(v.odometer_unit)),
      factRow('Fuel', label(V.FUEL_TYPES, v.fuel_type)),
      factRow('Make and model', make ? esc(make) : '—'),
      factRow('Year', v.manufacture_year ? esc(v.manufacture_year) : '—'),
      factRow('Engine or battery', v.engine_cc ? esc(v.engine_cc) + ' cc' : v.battery_kwh ? esc(v.battery_kwh) + ' kWh' : '—'),
      factRow('Transmission', label(V.TRANSMISSIONS, v.transmission)),
      factRow('Bought', (v.purchase_date ? esc(v.purchase_date) : '—') + (v.purchase_price ? ' · ' + moneyText(v.purchase_price, v.currency) : '')),
      factRow('Ownership', label(V.OWNERSHIP, v.ownership)),
      factRow('Loan', v.loan_outstanding ? moneyText(v.loan_outstanding, v.currency) + ' outstanding' + (v.loan_emi ? ' · ' + moneyText(v.loan_emi, v.currency) + ' a month' : '') + (v.loan_provider ? ' · ' + esc(v.loan_provider) : '') : '—'),
      factRow('Insurance', v.insurance_provider || v.insurance_policy ? esc([v.insurance_provider, v.insurance_policy].filter(Boolean).join(' · ')) : '—')
    ].join('');
    var expiryHtml = expiries.length ? '<ul class="list-plain">' + expiries.map(function (e) {
      return '<li>' + esc(e.label) + ' · ' + esc(e.date) + ' ' + badge(e.status) + '</li>';
    }).join('') + '</ul>' : '<p class="muted">No expiry dates in the vehicle profile.</p>';
    var archiveBtn = v.archived
      ? '<button class="btn btn-secondary btn-small" type="button" data-action="veh-archive" data-id="' + esc(v.id) + '" data-archive="false">Restore this vehicle</button>'
      : '<button class="btn btn-secondary btn-small" type="button" data-action="veh-archive" data-id="' + esc(v.id) + '" data-archive="true">Archive this vehicle</button>';
    return '<section class="card mt12"><h2 class="h-card-title">Key details</h2><dl class="veh-facts">' + facts + '</dl></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Costs so far</h2>' +
      '<p class="small">Maintenance: ' + (cost.maintenance ? esc(cost.maintenance) : 'nothing recorded yet') + '</p>' +
      '<p class="small">Linked expenses: ' + (cost.linked ? esc(cost.linked) : 'nothing linked yet') + '</p></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Dates to watch</h2>' + expiryHtml + '</section>' +
      '<section class="card mt12"><h2 class="h-card-title">Next reminder</h2>' + (next
        ? '<p>' + esc(next.reminder.title) + ' ' + badge(next.status) + '</p>'
        : '<p class="muted">No open reminders. Add one from the Reminders tab.</p>') + '</section>' +
      (v.archived ? '' : '<details class="card mt12"><summary>Edit vehicle details</summary>' +
        vehicleFormHtml(hid, v, 'form-veh-edit', 'veh-e-', 'Save changes', v.id) + '</details>') +
      '<p class="row-wrap mt12">' + archiveBtn + '</p>';
  }

  function recordRows(st, vid, u) {
    var rows = V.filterRecords(st.records.filter(function (r) { return r.vehicle_id === vid; }), { q: u.q, category: u.category });
    if (!rows.length) return '<p class="muted">No service records match these choices.</p>';
    return '<ul class="list-plain">' + rows.map(function (r) {
      var linked = r.transaction_id ? '<span class="small">Expense linked</span>' : '<span class="small muted">No expense linked</span>';
      var unlink = r.transaction_id ? ' <button class="btn btn-secondary btn-small" type="button" data-action="veh-maint-unlink" data-id="' + esc(r.id) + '">Unlink expense</button>' : '';
      return '<li class="veh-row"><strong>' + esc(r.service_on) + '</strong> · ' + esc(V.MAINT_CATEGORIES[r.category]) +
        (r.provider ? ' · ' + esc(r.provider) : '') + (r.odometer !== null && r.odometer !== undefined ? ' · ' + esc(r.odometer) + ' ' + esc((vehicleById(st, vid) || {}).odometer_unit || 'km') : '') +
        (r.description ? '<br><span class="small">' + esc(r.description) + '</span>' : '') +
        '<br>' + moneyText(r.total_amount, r.currency) + ' · ' + linked + ' ' + unlink +
        ' <button class="btn btn-secondary btn-small" type="button" data-action="veh-maint-archive" data-id="' + esc(r.id) + '" data-archive="true">Archive</button></li>';
    }).join('') + '</ul>';
  }
  function docRows(st, vid, u) {
    var rows = V.filterDocuments(st.documents.filter(function (d) { return d.vehicle_id === vid; }), { q: u.q });
    if (!rows.length) return '<p class="muted">No documents match these choices.</p>';
    return '<ul class="list-plain">' + rows.map(function (d) {
      var status = V.expiryStatus(d.expires_on, today());
      return '<li class="veh-row"><strong>' + esc(d.title) + '</strong> · ' + esc(V.DOC_TYPES[d.doc_type]) +
        (d.issued_on ? ' · issued ' + esc(d.issued_on) : '') + (d.expires_on ? ' · expires ' + esc(d.expires_on) + ' ' + (status ? badge(status) : '') : '') +
        (d.notes ? '<br><span class="small">' + esc(d.notes) + '</span>' : '') +
        ' <button class="btn btn-secondary btn-small" type="button" data-action="veh-doc-archive" data-id="' + esc(d.id) + '" data-archive="true">Archive</button></li>';
    }).join('') + '</ul>';
  }
  function reminderRows(st, vid, u) {
    var v = vehicleById(st, vid), ctx = ctxFor(v);
    var rows = V.filterReminders(st.reminders.filter(function (r) { return r.vehicle_id === vid; }), { q: u.q, status: u.status }, ctx);
    if (!rows.length) return '<p class="muted">No reminders match these choices.</p>';
    return '<ul class="list-plain">' + rows.map(function (r) {
      var status = V.reminderStatus(r, ctx), rem = V.reminderRemaining(r, ctx);
      var due = [];
      if (r.due_on) due.push('due ' + esc(r.due_on) + (rem.days !== null ? ' (' + (rem.days < 0 ? Math.abs(rem.days) + ' days ago' : rem.days + ' days left') + ')' : ''));
      if (r.due_odometer !== null && r.due_odometer !== undefined) due.push('due at ' + esc(r.due_odometer) + ' ' + esc(v.odometer_unit) + (rem.km !== null ? ' (' + esc(rem.km) + ' ' + esc(v.odometer_unit) + ' left)' : ' (add the current reading to track it)'));
      var body = '<strong>' + esc(r.title) + '</strong> · ' + esc(V.REMINDER_TYPES[r.reminder_type]) + ' ' + badge(status) + '<br><span class="small">' + due.join(' · ') + '</span>';
      if (status === 'completed') {
        body += '<br><span class="small">Done on ' + esc(r.completed_on) + (r.completed_odometer ? ' at ' + esc(r.completed_odometer) + ' ' + esc(v.odometer_unit) : '') + '</span>';
      } else {
        body += '<details class="veh-section"><summary>Mark as done</summary>' +
          '<form id="form-veh-rem-done-' + esc(r.id) + '" novalidate>' +
          '<div class="field"><label for="veh-c-' + esc(r.id) + '-on">Date it was done (required)</label><input class="input" id="veh-c-' + esc(r.id) + '-on" name="completed_on" type="date" value="' + today() + '" required></div>' +
          '<div class="field"><label for="veh-c-' + esc(r.id) + '-odo">Odometer reading (optional)</label><input class="input" id="veh-c-' + esc(r.id) + '-odo" name="completed_odometer" inputmode="numeric" value="' + esc(v.current_odometer) + '"></div>' +
          '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Record as done</button></form></details>';
      }
      return '<li class="veh-row">' + body + ' <button class="btn btn-secondary btn-small" type="button" data-action="veh-rem-archive" data-id="' + esc(r.id) + '" data-archive="true">Archive</button></li>';
    }).join('') + '</ul>';
  }
  function linkRows(st, vid) {
    var rows = st.links.filter(function (l) { return l.vehicle_id === vid && !l.archived; });
    if (!rows.length) return '<p class="muted">No vehicle expenses linked yet.</p>';
    return '<ul class="list-plain">' + rows.map(function (l) {
      var tx = txById(st, l.transaction_id);
      return '<li class="veh-row"><strong>' + esc(V.EXPENSE_ROLES[l.role]) + '</strong> · ' + (tx ? txLabel(tx) : 'Expense not in the recent list') +
        ' <button class="btn btn-secondary btn-small" type="button" data-action="veh-link-archive" data-id="' + esc(l.id) + '" data-archive="true">Unlink</button></li>';
    }).join('') + '</ul>';
  }

  /* Results for each search scope. Y.vehicleSearch re-renders only the results box, so focus stays in the search field. */
  var RESULTS = {
    list: function (st) { return vehicleCards(st, V.filterVehicles(st.vehicles, { q: UI.list.q, status: UI.list.status })); },
    maint: function (st, vid) { return recordRows(st, vid, UI.maint); },
    docs: function (st, vid) { return docRows(st, vid, UI.docs); },
    rem: function (st, vid) { return reminderRows(st, vid, UI.rem); }
  };

  function searchBox(scope, vid, placeholder, selectHtml) {
    return '<div class="veh-filters">' +
      '<div class="field"><label for="veh-q-' + esc(scope) + '">Search</label><input class="input" id="veh-q-' + esc(scope) + '" type="search" autocomplete="off" data-veh-search data-scope="' + esc(scope) + '" data-vid="' + esc(vid) + '" value="' + esc(UI[scope].q) + '" placeholder="' + esc(placeholder) + '"></div>' +
      (selectHtml || '') + '</div>';
  }
  function maintenancePanel(st, v, hid) {
    var cost = V.costSummary(st.totals, v.id);
    var unlinked = st.records.filter(function (r) { return r.vehicle_id === v.id && !r.archived && !r.transaction_id; });
    var used = linkedTransactionIds(st);
    var cats = Object.keys(V.MAINT_CATEGORIES).map(function (k) { return '<option value="' + esc(k) + '"' + (UI.maint.category === k ? ' selected' : '') + '>' + esc(V.MAINT_CATEGORIES[k]) + '</option>'; }).join('');
    var catSelect = '<div class="field"><label for="veh-cat-maint">Service type</label><select class="input" id="veh-cat-maint" data-veh-filter data-scope="maint" data-filter="category" data-vid="' + esc(v.id) + '"><option value="">All types</option>' + cats + '</select></div>';
    var recordOptions = unlinked.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.service_on) + ' · ' + esc(V.MAINT_CATEGORIES[r.category]) + ' · ' + moneyText(r.total_amount, r.currency) + '</option>'; }).join('');
    var linkable = V.linkableTransactions(st.transactions, st.links, st.records, null);
    var linkOptions = linkable.map(function (tx) { return '<option value="' + esc(tx.id) + '">' + txLabel(tx) + '</option>'; }).join('');
    var accountOptions = st.accounts.map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(a.name) + ' · ' + esc(a.currency) + '</option>'; }).join('');
    return '<section class="card mt12"><h2 class="h-card-title">Totals</h2><p class="small">Maintenance so far: ' + (cost.maintenance ? esc(cost.maintenance) : 'nothing recorded yet') + '</p></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Service history</h2>' + searchBox('maint', v.id, 'Garage, work done or parts', catSelect) +
      '<div id="veh-results-maint" aria-live="polite">' + recordRows(st, v.id, UI.maint) + '</div></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Record a service</h2>' +
      '<form id="form-veh-maint-new" data-vehicle="' + esc(v.id) + '" novalidate>' +
      groupedFields(V.SPECS.maintenance, [
        ['category', 'service_on', 'odometer', 'provider'],
        ['description', 'parts_replaced', 'labour_cost', 'parts_cost', 'other_charges', 'payment_method', 'warranty_text'],
        ['next_service_on', 'next_service_odometer', 'notes']
      ], 'veh-m-', { service_on: today() }, ['Work done and costs', 'Next service and notes']) +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Save service record</button></form></section>' +
      (unlinked.length && linkable.length ? '<section class="card mt12"><h2 class="h-card-title">Link an existing expense</h2>' +
        '<p class="small muted">Pick a service record and the expense already in your transactions. Nothing is copied, so the total is not counted twice.</p>' +
        '<form id="form-veh-maint-link" novalidate>' +
        '<div class="field"><label for="veh-ml-record">Service record</label><select class="input" id="veh-ml-record" name="record" required><option value="">Choose…</option>' + recordOptions + '</select></div>' +
        '<div class="field"><label for="veh-ml-tx">Expense</label><select class="input" id="veh-ml-tx" name="transaction" required><option value="">Choose…</option>' + linkOptions + '</select></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Link expense</button></form></section>' : '') +
      (unlinked.length && st.maintCategoryId && accountOptions ? '<section class="card mt12"><h2 class="h-card-title">Record a service as an expense</h2>' +
        '<p class="small muted">Creates one expense in the Vehicle Maintenance category and links it to the record.</p>' +
        '<form id="form-veh-maint-expense" novalidate>' +
        '<div class="field"><label for="veh-me-record">Service record</label><select class="input" id="veh-me-record" name="record" required><option value="">Choose…</option>' + recordOptions + '</select></div>' +
        '<div class="field"><label for="veh-me-account">Paid from</label><select class="input" id="veh-me-account" name="account" required><option value="">Choose…</option>' + accountOptions + '</select></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Create expense</button></form></section>' : '');
  }
  function documentsPanel(st, v) {
    return '<section class="card mt12"><h2 class="h-card-title">Documents</h2>' +
      '<p class="small muted">Records the document, its dates and where to find it. Files are not stored here.</p>' +
      searchBox('docs', v.id, 'Title or document type') +
      '<div id="veh-results-docs" aria-live="polite">' + docRows(st, v.id, UI.docs) + '</div></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Add a document</h2>' +
      '<form id="form-veh-doc-new" data-vehicle="' + esc(v.id) + '" novalidate>' +
      fieldsBlock(V.SPECS.document, ['doc_type', 'title', 'issued_on', 'expires_on', 'notes'], 'veh-d-', {}) +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Save document</button></form></section>';
  }
  function fieldsBlock(spec, keys, prefix, values) {
    return '<div class="veh-fields">' + keys.map(function (k) { return fieldHtml(specByKey(spec, k), prefix, values[k]); }).join('') + '</div>';
  }
  function remindersPanel(st, v) {
    var statusOpts = [['', 'All'], ['overdue', 'Overdue'], ['due_soon', 'Due soon'], ['upcoming', 'Upcoming'], ['completed', 'Completed']];
    var sel = '<div class="field"><label for="veh-st-rem">Show</label><select class="input" id="veh-st-rem" data-veh-filter data-scope="rem" data-filter="status" data-vid="' + esc(v.id) + '">' +
      statusOpts.map(function (o) { return '<option value="' + o[0] + '"' + (UI.rem.status === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
    return '<section class="card mt12"><h2 class="h-card-title">Reminders</h2>' +
      '<p class="small muted">Reminders use dates or odometer readings you enter. Nothing is sent outside the app.</p>' +
      searchBox('rem', v.id, 'Reminder title or type', sel) +
      '<div id="veh-results-rem" aria-live="polite">' + reminderRows(st, v.id, UI.rem) + '</div></section>' +
      '<section class="card mt12"><h2 class="h-card-title">Add a reminder</h2>' +
      '<form id="form-veh-rem-new" data-vehicle="' + esc(v.id) + '" novalidate>' +
      fieldsBlock(V.SPECS.reminder, ['reminder_type', 'title', 'due_on', 'due_odometer'], 'veh-r-', {}) +
      '<details class="veh-section"><summary>Notice settings</summary><p class="small muted">Leave blank for 30 days and 500 km.</p>' +
      fieldsBlock(V.SPECS.reminder, ['lead_days', 'lead_km'], 'veh-r-', {}) + '</details>' +
      '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Save reminder</button></form></section>';
  }
  function expensesPanel(st, v) {
    var linkable = V.linkableTransactions(st.transactions, st.links, st.records, null);
    var roles = Object.keys(V.EXPENSE_ROLES).map(function (k) { return '<option value="' + esc(k) + '">' + esc(V.EXPENSE_ROLES[k]) + '</option>'; }).join('');
    var opts = linkable.map(function (tx) { return '<option value="' + esc(tx.id) + '">' + txLabel(tx) + '</option>'; }).join('');
    return '<section class="card mt12"><h2 class="h-card-title">Vehicle expenses</h2>' +
      '<p class="small muted">Insurance, registration, parking and similar costs. Each is a transaction you already recorded; linking adds no new spending.</p>' +
      linkRows(st, v.id) + '</section>' +
      (linkable.length ? '<section class="card mt12"><h2 class="h-card-title">Link an expense</h2>' +
        '<form id="form-veh-link" data-vehicle="' + esc(v.id) + '" novalidate>' +
        '<div class="field"><label for="veh-x-tx">Expense</label><select class="input" id="veh-x-tx" name="transaction" required><option value="">Choose…</option>' + opts + '</select></div>' +
        '<div class="field"><label for="veh-x-role">What was it for?</label><select class="input" id="veh-x-role" name="role" required><option value="">Choose…</option>' + roles + '</select></div>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Link expense</button></form></section>'
        : '<p class="muted mt12">Record an expense in Household money first, then link it here.</p>');
  }
  var PANELS = {
    overview: function (st, v, hid) { return overviewPanel(st, v, hid); },
    fuel: function (st, v, hid) { return S.fuelPanel(st, v, hid); },
    maintenance: function (st, v) { return maintenancePanel(st, v); },
    documents: function (st, v) { return documentsPanel(st, v); },
    reminders: function (st, v) { return remindersPanel(st, v); },
    expenses: function (st, v) { return expensesPanel(st, v); }
  };

  S.cloudVehicle = function (ctx) {
    var hid = ctx.id, st = ensure(hid);
    if (!st.ready) return loading();
    if (st.error) return failed(st.error, hid);
    var v = vehicleById(st, ctx.vid);
    if (!v) return '<p>That vehicle was not found in this household.</p><p class="mt12"><a href="#/cloud/household/' + esc(hid) + '/vehicles">Back to vehicles</a></p>';
    var tab = TAB_KEYS.indexOf(ctx.tab) >= 0 ? ctx.tab : 'overview';
    var base = '#/cloud/household/' + esc(hid) + '/vehicles/' + esc(v.id) + '/';
    var nav = '<nav class="veh-tabs" aria-label="Vehicle sections">' + TABS.map(function (x) {
      return '<a class="veh-tab" href="' + base + x[0] + '"' + (x[0] === tab ? ' aria-current="page"' : '') + '>' + esc(x[1]) + '</a>';
    }).join('') + '</nav>';
    return '<p class="small"><a href="#/cloud/household/' + esc(hid) + '/vehicles">← All vehicles</a></p>' +
      '<h1 class="display">' + esc(v.name) + '</h1>' +
      '<p class="lede">' + esc(V.VEHICLE_TYPES[v.vehicle_type]) + (v.registration_number ? ' · ' + esc(v.registration_number) : '') + (v.archived ? ' · archived' : '') + '</p>' +
      nav + '<div class="veh-panel">' + PANELS[tab](st, v, hid) + '</div>';
  };

  /* ---------- search and filter (typing re-renders only the results) ---------- */
  Y.vehicleSearch = function (el) {
    var scope = el.getAttribute('data-scope'), st = Y.vehicleState;
    if (!UI[scope] || !st || !st.ready) return;
    if (el.tagName === 'SELECT') UI[scope][el.getAttribute('data-filter')] = el.value;
    else UI[scope].q = el.value;
    var box = document.getElementById('veh-results-' + scope);
    if (box) box.innerHTML = RESULTS[scope](st, el.getAttribute('data-vid'));
  };

  /* ---------- actions that archive or unlink: each one reloads the data ---------- */
  Y.vehicleAction = function (name, el) {
    var id = el.getAttribute('data-id'), on = el.getAttribute('data-archive') === 'true', call = null;
    switch (name) {
      case 'veh-archive': call = ['set_vehicle_archived', { p_vehicle: id, p_archived: on }]; break;
      case 'veh-maint-archive': call = ['set_maintenance_archived', { p_record: id, p_archived: on }]; break;
      case 'veh-maint-unlink': call = ['unlink_maintenance_expense', { p_record: id }]; break;
      case 'veh-doc-archive': call = ['set_vehicle_document_archived', { p_document: id, p_archived: on }]; break;
      case 'veh-rem-archive': call = ['set_service_reminder_archived', { p_reminder: id, p_archived: on }]; break;
      case 'veh-link-archive': call = ['set_vehicle_expense_archived', { p_link: id, p_archived: on }]; break;
      default: return;
    }
    Y.cloud.rpc(call[0], call[1]).then(function () {
      resetVehicles(); Y.route();
    }, function (err) { Y.flash(err.message); });
  };

  /* ---------- form submissions ---------- */
  function run(form, message, fn, args, onOk) {
    busy(form, true);
    return Y.cloud.rpc(fn, args).then(function (res) {
      resetVehicles();
      if (onOk) return onOk(res);
      Y.route();
    }, function (err) { busy(form, false); message(form, 'error', err.message); });
  }

  Y.submitVehicle = function (form, message, setError) {
    var id = form.id, hid = form.getAttribute('data-household'), vid = form.getAttribute('data-vehicle'), res, raw;
    function bad(prefix, r) { show(form, setError, prefix + r.error.field, r.error.text); return null; }

    if (id === 'form-veh-new') {
      res = V.vehicleDetails(valuesOf(form, keysOf(V.SPECS.vehicle)), { today: today() });
      if (res.error) return bad('veh-n-', res);
      return run(form, message, 'create_vehicle', { p_household: hid, p_details: res.details }, function (newId) {
        Y.go('#/cloud/household/' + hid + '/vehicles/' + newId + '/overview');
      });
    }
    if (id === 'form-veh-edit') {
      res = V.vehicleDetails(valuesOf(form, keysOf(V.SPECS.vehicle)), { today: today() });
      if (res.error) return bad('veh-e-', res);
      return run(form, message, 'update_vehicle', { p_vehicle: vid, p_details: res.details });
    }
    if (id === 'form-veh-maint-new') {
      res = V.maintenanceDetails(valuesOf(form, keysOf(V.SPECS.maintenance)), { today: today() });
      if (res.error) return bad('veh-m-', res);
      return run(form, message, 'add_maintenance_record', { p_vehicle: vid, p_details: res.details });
    }
    if (id === 'form-veh-maint-link') {
      raw = valuesOf(form, ['record', 'transaction']);
      if (!raw.record) return show(form, setError, 'veh-ml-record', 'Choose the service record.'), null;
      if (!raw.transaction) return show(form, setError, 'veh-ml-tx', 'Choose the expense to link.'), null;
      return run(form, message, 'link_maintenance_expense', { p_record: raw.record, p_transaction: raw.transaction });
    }
    if (id === 'form-veh-maint-expense') {
      raw = valuesOf(form, ['record', 'account']);
      var st = Y.vehicleState;
      if (!raw.record) return show(form, setError, 'veh-me-record', 'Choose the service record.'), null;
      if (!raw.account) return show(form, setError, 'veh-me-account', 'Choose the account it was paid from.'), null;
      if (!st || !st.maintCategoryId) return message(form, 'error', 'The Vehicle Maintenance category is not available. Try again in a moment.'), null;
      var fp = raw.record + '|' + raw.account;
      if (keyState.fp !== fp) keyState = { fp: fp, key: newKey() };
      return run(form, message, 'create_maintenance_expense', { p_record: raw.record, p_account: raw.account, p_category: st.maintCategoryId, p_client_key: keyState.key }, function () {
        keyState = { fp: '', key: '' }; Y.vehicleState = null; Y.route();
      });
    }
    if (id === 'form-veh-doc-new') {
      res = V.documentDetails(valuesOf(form, keysOf(V.SPECS.document)));
      if (res.error) return bad('veh-d-', res);
      return run(form, message, 'add_vehicle_document', { p_vehicle: vid, p_details: res.details });
    }
    if (id === 'form-veh-rem-new') {
      res = V.reminderDetails(valuesOf(form, keysOf(V.SPECS.reminder)));
      if (res.error) return bad('veh-r-', res);
      return run(form, message, 'add_service_reminder', { p_vehicle: vid, p_details: res.details });
    }
    if (id.indexOf('form-veh-rem-done-') === 0) {
      var rid = id.slice('form-veh-rem-done-'.length);
      var pre = 'veh-c-' + rid + '-';
      var done = V.completionValues(valuesOf(form, ['completed_on', 'completed_odometer']), today());
      if (done.error) return show(form, setError, pre + (done.error.field === 'completed_on' ? 'on' : 'odo'), done.error.text), null;
      return run(form, message, 'complete_service_reminder', {
        p_reminder: rid, p_completed_on: done.values.completed_on,
        p_completed_odometer: done.values.completed_odometer === null ? null : Number(done.values.completed_odometer), p_maintenance: null
      });
    }
    if (id === 'form-veh-link') {
      res = V.linkValues(valuesOf(form, ['transaction', 'role']));
      if (res.error) return show(form, setError, 'veh-x-' + (res.error.field === 'role' ? 'role' : 'tx'), res.error.text), null;
      return run(form, message, 'link_vehicle_expense', { p_vehicle: vid, p_transaction: res.values.transaction, p_role: res.values.role });
    }
    return null;
  };

})();
