/* YUMNAN household gas screens: LPG connections, cylinders and refills with duration intelligence and price history,
   and piped gas accounts with meter readings and bills. Everything is read through Supabase (RLS and security-definer
   functions); durations and actual spend come from the database, and the browser only summarises them (app/gas.js). */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, G = Y.gas, V = Y.vehicles;
  var S = (Y.screens = Y.screens || {});

  /* Filter choices survive re-rendering. */
  var UI = { hist: { q: '', connection: '', cylinder: '', from: '', to: '', archived: false } };
  var keyState = { fp: '', key: '' };

  function t(x) { return x === null || x === undefined ? '' : String(x); }
  function esc(x) { return E(t(x)); }
  function today() { return V.isoDate(new Date()); }
  function monthStart() { return today().slice(0, 7) + '-01'; }
  function yearStart() { return today().slice(0, 4) + '-01-01'; }
  function newKey() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = new Uint8Array(16); window.crypto.getRandomValues(b);
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function reloadGas() { Y.gasState = null; Y.route(); }
  function fxBusy(form, on) {
    var b = form.querySelector('button[type="submit"]');
    if (b) { b.disabled = on; b.setAttribute('aria-busy', String(on)); }
  }
  function fxShow(form, setError, id, text) {
    var el = form.querySelector('#' + id);
    if (el) {
      var d = el.closest('details');
      while (d) { d.open = true; d = d.parentElement ? d.parentElement.closest('details') : null; }
    }
    setError(form, id, text);
  }
  /* Reads named fields from a form; the name attribute matches the field name used by app/gas.js. */
  function vals(form, names) {
    var o = {};
    names.forEach(function (n) { var el = form.querySelector('[name="' + n + '"]'); o[n] = el ? el.value : ''; });
    return o;
  }
  function fieldId(prefix, name) { return 'gas-' + prefix + '-' + name; }
  function byId(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0] || null; }
  function sizeOf(cyl) { return cyl && cyl.size_value !== null && cyl.size_value !== undefined ? { value: cyl.size_value, unit: cyl.size_unit } : null; }
  function options(map, selected) {
    return Object.keys(map).map(function (k) { return '<option value="' + esc(k) + '"' + (k === selected ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join('');
  }
  function selectOpts(list, labelFn, selected, placeholder) {
    return (placeholder ? '<option value="">' + esc(placeholder) + '</option>' : '') + list.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (x.id === selected ? ' selected' : '') + '>' + esc(labelFn(x)) + '</option>';
    }).join('');
  }
  function field(prefix, name, text, opts) {
    var o = opts || {}, id = fieldId(prefix, name), type = o.type || 'text';
    var attrs = ' id="' + id + '" name="' + name + '"' + (o.required ? ' required' : '') + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') +
      (o.inputmode ? ' inputmode="' + o.inputmode + '"' : '') + (o.maxlength ? ' maxlength="' + o.maxlength + '"' : '') + ' value="' + esc(o.value || '') + '"';
    var control = o.select ? '<select class="input" ' + attrs.replace(' value="' + esc(o.value || '') + '"', '') + '>' + o.select + '</select>' :
      o.textarea ? '<textarea class="input" rows="2"' + attrs.replace(' value="' + esc(o.value || '') + '"', '') + '>' + esc(o.value || '') + '</textarea>' :
      '<input class="input" type="' + type + '"' + attrs + '>';
    var hint = o.hint ? '<span class="small muted">' + esc(o.hint) + '</span>' : '';
    return '<div class="field"><label for="' + id + '">' + esc(text) + (o.required ? ' <span class="muted">(required)</span>' : '') + '</label>' + control + hint + '</div>';
  }
  function submitRow(label) { return '<p class="form-message" id="form-message" role="status"></p><button class="btn btn-primary" type="submit">' + esc(label) + '</button>'; }

  /* ---------- loading ---------- */
  function loadAll(hid) {
    var st = Y.gasState = { hid: hid, loading: true, ready: false, error: null };
    var q = 'household_id=eq.' + encodeURIComponent(hid);
    Promise.all([
      Y.cloud.select('lpg_connections?select=*&' + q + '&order=created_at.asc'),
      Y.cloud.select('lpg_cylinders?select=*&' + q + '&order=created_at.asc'),
      Y.cloud.select('lpg_refills?select=*&' + q + '&order=refill_on.desc,created_at.desc&limit=1000'),
      Y.cloud.select('png_connections?select=*&' + q + '&order=created_at.asc'),
      Y.cloud.select('png_readings?select=*&' + q + '&order=read_on.desc&limit=1000'),
      Y.cloud.select('accounts?select=id,name,currency,archived&' + q + '&order=created_at.asc'),
      Y.cloud.rpc('gas_actual_spend', { p_household: hid, p_from: monthStart(), p_to: today() }).catch(function () { return []; }),
      Y.cloud.rpc('gas_actual_spend', { p_household: hid, p_from: yearStart(), p_to: today() }).catch(function () { return []; })
    ]).then(function (r) {
      st.connections = r[0] || []; st.cylinders = r[1] || []; st.refills = r[2] || [];
      st.pngConnections = r[3] || []; st.readings = r[4] || []; st.accounts = (r[5] || []).filter(function (a) { return !a.archived; });
      st.spendMonth = r[6] || []; st.spendYear = r[7] || [];
      return Promise.all(st.cylinders.map(function (c) {
        return Y.cloud.rpc('lpg_cylinder_intervals', { p_household: hid, p_cylinder: c.id }).then(function (rows) { return [c.id, rows || []]; });
      }));
    }).then(function (pairs) {
      st.intervals = {};
      pairs.forEach(function (p) { st.intervals[p[0]] = p[1]; });
    }).catch(function (err) {
      st.error = (err && err.message) || 'Could not load the gas records for this household.';
    }).then(function () { st.loading = false; st.ready = true; Y.route(); });
  }
  function ensureGas(hid) {
    var st = Y.gasState;
    if (!st || st.hid !== hid) { loadAll(hid); st = Y.gasState; }
    return st;
  }
  Y.ensureGas = ensureGas;

  /* ---------- derived figures for the page ---------- */
  function spendText(rows, kind) {
    var list = (rows || []).filter(function (r) { return r.kind === kind; });
    if (!list.length) return null;
    return list.map(function (r) { return r.currency + ' ' + V.fromCents(V.toCents(String(r.amount))); }).join(' · ');
  }
  function allIntervals(st) {
    var out = [];
    st.cylinders.forEach(function (c) { out = out.concat(st.intervals[c.id] || []); });
    return out;
  }
  function cardsFor(st, now) {
    var active = st.refills.filter(function (r) { return !r.archived; });
    var stats = G.cylinderStats(allIntervals(st), now);
    var lastRefill = active.length ? active[0] : null;
    var cards = [];
    var monthTxt = spendText(st.spendMonth, 'lpg');
    cards.push(['LPG spend this month', monthTxt ? esc(monthTxt) : '<span class="muted">Nothing recorded this month</span>', 'Actual, from linked expenses']);
    cards.push(['Latest refill', lastRefill ? esc(lastRefill.refill_on) + ' · ' + esc(lastRefill.currency) + ' ' + V.fromCents(V.toCents(String(lastRefill.total_paid))) : '<span class="muted">No refills yet</span>', lastRefill ? esc(lastRefill.distributor || 'Distributor not recorded') : '']);
    cards.push(['Days since last refill', stats.daysSince === null ? '<span class="muted">No refills yet</span>' : esc(stats.daysSince), '']);
    cards.push(['Average duration', stats.average === null ? '<span class="muted">Needs two refills of one cylinder</span>' : esc(stats.average) + ' days', stats.periods + ' measured period' + (stats.periods === 1 ? '' : 's')]);
    cards.push(['Estimated next refill', stats.nextEstimateOn ? 'Around ' + esc(stats.nextEstimateOn) : '<span class="muted">Not enough history</span>', 'Estimate from past durations, not a booking']);
    var price = G.priceHistory(active);
    cards.push(['Latest price', price.latest ? esc(price.latest.currency) + ' ' + V.fromCents(price.latest.priceC) + (price.latest.perKgC !== null ? ' · ' + esc(price.latest.currency) + ' ' + V.fromCents(price.latest.perKgC) + ' per kg' : '') : '<span class="muted">No price recorded yet</span>', price.latest ? esc(price.latest.on) : '']);
    var activeReadings = st.readings.filter(function (r) { return !r.archived; });
    var png = G.pngStats(activeReadings);
    cards.push(['Piped gas, latest reading', png.latest ? esc(png.latest.current_reading - png.latest.previous_reading) + ' ' + esc(png.latest.reading_unit === 'm3' ? 'm³' : 'SCM') + ' used' : '<span class="muted">No meter readings yet</span>', png.latest ? esc(png.latest.read_on) : '']);
    return { cards: cards, stats: stats };
  }

  /* ---------- sections ---------- */
  function connectionCard(st, c) {
    var cyls = st.cylinders.filter(function (x) { return x.connection_id === c.id; });
    var hid = st.hid;
    var archivedMark = c.status === 'archived' ? ' · archived' : '';
    var cylHtml = cyls.map(function (cy) {
      var rows = st.intervals[cy.id] || [];
      var s = G.cylinderStats(rows, today());
      var size = G.isUnknownSize(cy) ? '<span class="pill is-warning">Size unknown: cost per kg unavailable</span>' : esc(G.sizeText(cy.size_value, cy.size_unit));
      var est = s.nextEstimateOn ? '<span class="small">Estimated next refill: around ' + esc(s.nextEstimateOn) + ' (estimate)</span>' : '';
      var avg = s.average !== null ? '<span class="small">Average ' + esc(s.average) + ' days · average daily cost ' + esc(s.currency || '') + ' ' + V.fromCents(s.averageDailyCost) + ' · estimated monthly ' + esc(s.currency || '') + ' ' + V.fromCents(s.estimatedMonthly) + ' (estimate)</span>' : '<span class="small muted">One refill shows no average yet.</span>';
      return '<li class="veh-row"><div><strong>' + esc(cy.nickname) + '</strong> <span class="small muted">' + esc(G.CYLINDER_TYPES[cy.cylinder_type] || '') + ' · ' + esc(G.OWNERSHIP[cy.ownership] || '') + (cy.status !== 'active' ? ' · ' + esc(G.STATUS[cy.status]) : '') + '</span><br>' + size + '</div>' +
        '<div class="small">' + avg + (est ? '<br>' + est : '') + '</div>' +
        '<div class="row-wrap"><button class="btn btn-secondary btn-small" type="button" data-action="gas-cylinder-status" data-id="' + esc(cy.id) + '" data-status="' + (cy.status === 'archived' ? 'active' : 'archived') + '">' + (cy.status === 'archived' ? 'Restore' : 'Archive') + '</button></div></li>';
    }).join('');
    return '<article class="card mt12"><h3 class="h-card-title">' + esc(c.nickname) + '</h3>' +
      '<p class="small muted">' + esc(c.provider || 'Distributor not recorded') + ' · ' + esc(G.CONNECTION_TYPES[c.connection_type] || '') + ' · ' + esc(G.STATUS[c.status]) + archivedMark + (c.consumer_last4 ? ' · consumer number ending ' + esc(c.consumer_last4) : '') + '</p>' +
      (c.delivery_location ? '<p class="small">Delivery location: ' + esc(c.delivery_location) + '</p>' : '') +
      (cyls.length ? '<ul class="veh-cards">' + cylHtml + '</ul>' : '<p class="muted">No cylinders yet. Add one below.</p>') +
      '<div class="row-wrap mt8">' +
      (c.consumer_last4 ? '<button class="btn btn-secondary btn-small" type="button" data-action="gas-reveal" data-kind="lpg" data-id="' + esc(c.id) + '">Show consumer number</button>' : '') +
      '<button class="btn btn-secondary btn-small" type="button" data-action="gas-lpg-status" data-id="' + esc(c.id) + '" data-status="' + (c.status === 'archived' ? 'active' : 'archived') + '">' + (c.status === 'archived' ? 'Restore' : 'Archive') + '</button></div>' +
      '<details class="mt8"><summary>Add a cylinder to ' + esc(c.nickname) + '</summary>' +
      '<form id="form-gas-cylinder-' + esc(c.id) + '" data-household="' + esc(hid) + '" class="mt8" novalidate>' +
      field('cy-' + c.id, 'nickname', 'Nickname', { required: true, maxlength: 60, placeholder: 'Cylinder A' }) +
      field('cy-' + c.id, 'size_value', 'Size (leave blank if unknown)', { inputmode: 'decimal', placeholder: 'For example 14.2', hint: 'Common sizes: 5, 14.2, 19, 47.5 kg. Any size works.' }) +
      field('cy-' + c.id, 'size_unit', 'Unit', { select: options(G.UNITS, 'kg') }) +
      field('cy-' + c.id, 'cylinder_type', 'Type', { select: options(G.CYLINDER_TYPES, 'refillable') }) +
      field('cy-' + c.id, 'gas_type', 'Gas type', { select: options(G.GAS_TYPES, 'LPG') }) +
      field('cy-' + c.id, 'ownership', 'Ownership', { select: options(G.OWNERSHIP, 'owned') }) +
      field('cy-' + c.id, 'serial', 'Serial number (optional)', { maxlength: 40 }) +
      field('cy-' + c.id, 'notes', 'Notes (optional)', { textarea: true, maxlength: 500 }) +
      submitRow('Save cylinder') + '</form></details></article>';
  }

  function refillHistory(st) {
    var f = UI.hist;
    var rows = G.filterRefills(st.refills, { q: f.q, connection: f.connection, cylinder: f.cylinder, from: f.from, to: f.to, archived: f.archived });
    var cylName = function (id) { var c = byId(st.cylinders, id); return c ? c.nickname : 'Cylinder'; };
    var list = rows.slice(0, 60).map(function (r) {
      var kg = r.quantity !== null && r.quantity !== undefined ? G.sizeText(r.quantity, r.quantity_unit) : 'Quantity not recorded';
      var diff = r.total_paid !== r.calculated_total ? '<div class="small muted">Calculated ' + esc(r.currency) + ' ' + V.fromCents(V.toCents(String(r.calculated_total))) + ' · ' + esc(r.difference_note || '') + '</div>' : '';
      var edit = r.archived ? '' :
        '<details class="mt8"><summary>Correct this refill</summary>' + refillForm(st, r, 're-' + r.id, 'form-gas-refill-edit-' + r.id) + '</details>';
      return '<li class="veh-row"><div><strong>' + esc(r.refill_on) + '</strong> · ' + esc(cylName(r.cylinder_id)) + ' · ' + esc(kg) +
        '<br><span class="small">' + esc(r.currency) + ' ' + V.fromCents(V.toCents(String(r.total_paid))) + ' · ' + esc(r.distributor || 'Distributor not recorded') + (r.delivery_mode === 'collection' ? ' · collected' : '') + '</span>' + diff + '</div>' +
        '<div class="row-wrap"><button class="btn btn-secondary btn-small" type="button" data-action="gas-refill-archive" data-id="' + esc(r.id) + '" data-archive="' + (r.archived ? 'false' : 'true') + '">' + (r.archived ? 'Restore' : 'Archive') + '</button></div>' + edit + '</li>';
    }).join('');
    var filters = '<form id="form-gas-filter" class="row-wrap mt8" novalidate>' +
      '<div class="field"><label for="gas-f-q">Search</label><input class="input" id="gas-f-q" name="q" type="search" value="' + esc(f.q) + '" placeholder="Distributor, receipt, notes"></div>' +
      '<div class="field"><label for="gas-f-connection">Connection</label><select class="input" id="gas-f-connection" name="connection">' + selectOpts(st.connections, function (c) { return c.nickname; }, f.connection, 'All connections') + '</select></div>' +
      '<div class="field"><label for="gas-f-cylinder">Cylinder</label><select class="input" id="gas-f-cylinder" name="cylinder">' + selectOpts(st.cylinders, function (c) { return c.nickname; }, f.cylinder, 'All cylinders') + '</select></div>' +
      '<div class="field"><label for="gas-f-from">From</label><input class="input" id="gas-f-from" name="from" type="date" value="' + esc(f.from) + '"></div>' +
      '<div class="field"><label for="gas-f-to">To</label><input class="input" id="gas-f-to" name="to" type="date" value="' + esc(f.to) + '"></div>' +
      '<div class="field"><label><input type="checkbox" name="archived"' + (f.archived ? ' checked' : '') + '> Show archived</label></div>' +
      '<button class="btn btn-secondary btn-small" type="submit">Apply filters</button></form>';
    return filters + (rows.length ? '<ul class="veh-cards mt8">' + list + '</ul>' + (rows.length > 60 ? '<p class="small muted">Showing the 60 most recent. Narrow the filters to see more.</p>' : '') : '<p class="muted mt8">No refills match these filters.</p>');
  }

  /* One refill form, used for a new refill (prefix rn) and for a correction (prefix re-<id>). */
  function refillForm(st, prefill, prefix, formId) {
    var p = prefill || {};
    var isNew = !prefill;
    var conn = isNew ? (st.connections.filter(function (c) { return c.status === 'active'; })[0] || null) : byId(st.connections, p.connection_id);
    var connCyls = conn ? st.cylinders.filter(function (c) { return c.connection_id === conn.id && c.status === 'active'; }) : [];
    var cylSel = p.cylinder_id || (connCyls[0] ? connCyls[0].id : '');
    var accountBlock = isNew ?
      field(prefix, 'account', 'Paid from', { select: selectOpts(st.accounts, function (a) { return a.name + ' (' + a.currency + ')'; }, '', 'Choose an account') }) : '';
    var connBlock = isNew ?
      field(prefix, 'connection', 'Connection', { select: selectOpts(st.connections.filter(function (c) { return c.status === 'active'; }), function (c) { return c.nickname; }, conn ? conn.id : '', 'Choose a connection') }) +
      field(prefix, 'cylinder', 'Cylinder', { select: selectOpts(connCyls, function (c) { return c.nickname + (G.isUnknownSize(c) ? ' (size unknown)' : ' (' + G.sizeText(c.size_value, c.size_unit) + ')'); }, cylSel, 'Choose a cylinder') }) : '';
    var prev = isNew ? G.prefillFrom(st.refills.filter(function (r) { return !r.archived && r.cylinder_id === cylSel; })[0], today()) : null;
    var v = isNew ? Object.assign({ refill_on: today() }, prev) : p;
    return '<form id="' + formId + '" data-household="' + esc(st.hid) + '" data-refill="' + esc(p.id || '') + '" class="mt8" novalidate>' +
      connBlock + accountBlock +
      '<div class="row-wrap">' +
      field(prefix, 'refill_on', 'Refill date', { type: 'date', required: true, value: v.refill_on, maxlength: 10 }) +
      field(prefix, 'quantity', 'Quantity filled (optional if the cylinder size is set)', { inputmode: 'decimal', value: p.quantity || '', hint: 'Enter in the unit chosen next to it.' }) +
      field(prefix, 'quantity_unit', 'Unit', { select: options(G.UNITS, p.quantity_unit || 'kg') }) +
      '</div><div class="row-wrap">' +
      field(prefix, 'refill_price', 'Refill price', { inputmode: 'decimal', required: true, value: p.refill_price || '' }) +
      field(prefix, 'delivery_charge', 'Delivery charge', { inputmode: 'decimal', value: p.delivery_charge || '' }) +
      field(prefix, 'additional_charges', 'Additional charges', { inputmode: 'decimal', value: p.additional_charges || '' }) +
      field(prefix, 'discount', 'Discount', { inputmode: 'decimal', value: p.discount || '' }) +
      field(prefix, 'total_paid', 'Total actually paid', { inputmode: 'decimal', required: true, value: p.total_paid || '', hint: 'If this differs from the calculated total, explain below.' }) +
      '</div>' +
      field(prefix, 'difference_note', 'Explain any difference from the calculated total', { value: p.difference_note || '', maxlength: 300 }) +
      '<div class="row-wrap">' +
      field(prefix, 'distributor', 'Distributor', { value: v.distributor || '', maxlength: 80 }) +
      field(prefix, 'payment_method', 'Payment method', { select: options(G.PAYMENTS, p.payment_method || '').replace('<option value="cash"', '<option value="">Not recorded</option><option value="cash"') }) +
      field(prefix, 'delivery_mode', 'Delivery or collection', { select: options(G.DELIVERY, v.delivery_mode || 'delivery') }) +
      field(prefix, 'receipt_ref', 'Receipt reference', { value: p.receipt_ref || '', maxlength: 60 }) +
      '</div>' +
      field(prefix, 'notes', 'Notes (optional)', { textarea: true, value: p.notes || '', maxlength: 500 }) +
      submitRow(isNew ? 'Save refill' : 'Save correction') + '</form>';
  }

  function pngSection(st) {
    if (!st.pngConnections.length) return '<p class="muted">No piped gas account yet. Piped gas is kept apart from LPG and is recorded through meter readings.</p>';
    return st.pngConnections.map(function (c) {
      var reads = st.readings.filter(function (r) { return r.connection_id === c.id; });
      var ps = G.pngStats(reads);
      var rows = reads.slice(0, 12).map(function (r) {
        return '<li class="veh-row"><div><strong>' + esc(r.read_on) + '</strong> · ' + esc(t(r.current_reading - r.previous_reading)) + ' ' + esc(r.reading_unit === 'm3' ? 'm³' : 'SCM') + (r.archived ? ' · archived' : '') + '</div>' +
          '<div class="small">Bill ' + (r.bill_amount !== null && r.bill_amount !== undefined ? esc(r.bill_amount) + ' · paid ' + esc(r.payment_date) : '<span class="muted">not recorded</span>') + '</div>' +
          '<div class="row-wrap"><button class="btn btn-secondary btn-small" type="button" data-action="gas-png-reading-archive" data-id="' + esc(r.id) + '" data-archive="' + (r.archived ? 'false' : 'true') + '">' + (r.archived ? 'Restore' : 'Archive') + '</button></div></li>';
      }).join('');
      var lastRead = ps.latest ? ps.latest.current_reading : '';
      return '<article class="card mt12"><h3 class="h-card-title">' + esc(c.nickname) + '</h3>' +
        '<p class="small muted">' + esc(c.provider || 'Provider not recorded') + ' · billed ' + esc(G.BILLING[c.billing_frequency] || '') + ' · ' + esc(G.PNG_STATUS[c.status]) + (c.meter_id ? ' · meter ' + esc(c.meter_id) : '') + '</p>' +
        '<p class="small">' + (ps.count ? 'Average use ' + esc(ps.averageConsumption) + ' per reading' + (ps.averageBillCents !== null ? ' · average bill ' + V.fromCents(ps.averageBillCents) : '') : 'No readings yet.') + '</p>' +
        (rows ? '<ul class="veh-cards">' + rows + '</ul>' : '') +
        '<div class="row-wrap mt8"><button class="btn btn-secondary btn-small" type="button" data-action="gas-png-status" data-id="' + esc(c.id) + '" data-status="' + (c.status === 'archived' ? 'active' : 'archived') + '">' + (c.status === 'archived' ? 'Restore' : 'Archive') + '</button>' +
        (c.consumer_last4 ? '<button class="btn btn-secondary btn-small" type="button" data-action="gas-reveal" data-kind="png" data-id="' + esc(c.id) + '">Show consumer number</button>' : '') + '</div>' +
        '<details class="mt8"><summary>Add a meter reading or bill</summary>' +
        '<form id="form-gas-png-reading-' + esc(c.id) + '" data-household="' + esc(st.hid) + '" class="mt8" novalidate>' +
        '<div class="row-wrap">' +
        field('pr-' + c.id, 'read_on', 'Reading date', { type: 'date', required: true, value: today() }) +
        field('pr-' + c.id, 'previous_reading', 'Previous reading', { inputmode: 'decimal', required: true, value: lastRead }) +
        field('pr-' + c.id, 'current_reading', 'Current reading', { inputmode: 'decimal', required: true }) +
        field('pr-' + c.id, 'reading_unit', 'Unit', { select: options(G.PNG_UNITS, 'scm') }) +
        '</div><div class="row-wrap">' +
        field('pr-' + c.id, 'unit_price', 'Price per unit (optional)', { inputmode: 'decimal' }) +
        field('pr-' + c.id, 'fixed_charges', 'Fixed charges', { inputmode: 'decimal', value: '' }) +
        field('pr-' + c.id, 'taxes', 'Taxes', { inputmode: 'decimal', value: '' }) +
        field('pr-' + c.id, 'discounts', 'Discounts', { inputmode: 'decimal', value: '' }) +
        '</div><div class="row-wrap">' +
        field('pr-' + c.id, 'bill_amount', 'Bill paid (optional)', { inputmode: 'decimal', hint: 'The actual amount on the bill.' }) +
        field('pr-' + c.id, 'payment_date', 'Date paid', { type: 'date' }) +
        field('pr-' + c.id, 'account', 'Paid from', { select: selectOpts(st.accounts, function (a) { return a.name + ' (' + a.currency + ')'; }, '', 'Choose an account') }) +
        '</div>' + field('pr-' + c.id, 'notes', 'Notes (optional)', { textarea: true, maxlength: 500 }) +
        submitRow('Save reading') + '</form></details></article>';
    }).join('');
  }

  /* ---------- the page ---------- */
  S.cloudGas = function (ctx) {
    var hid = ctx.id, st = ensureGas(hid);
    var back = '<p class="small"><a href="#/cloud/household/' + esc(hid) + '">← Household</a></p>';
    if (!st.ready) return back + '<p class="muted" role="status">Loading gas records…</p>';
    if (st.error) return back + '<p class="error">' + esc(st.error) + '</p>';
    var now = today();
    var view = cardsFor(st, now);
    var price = G.priceHistory(st.refills.filter(function (r) { return !r.archived; }));
    var out = back + '<h1 class="display">Household gas</h1>' +
      '<p class="lede">LPG cylinders and refills, and piped gas meter readings. Spend is actual: it comes from the linked expenses. Anything marked estimate is not spend.</p>';

    out += '<div class="veh-cards">' + view.cards.map(function (c) {
      return '<div class="veh-card"><strong>' + esc(c[0]) + '</strong><p>' + c[1] + '</p>' + (c[2] ? '<p class="small muted">' + c[2] + '</p>' : '') + '</div>';
    }).join('') + '</div>';

    out += '<section class="card mt12" aria-labelledby="gas-refill-h"><h2 id="gas-refill-h" class="h-card-title">Record a refill</h2>' +
      (st.cylinders.length ? refillForm(st, null, 'rn', 'form-gas-refill-new') :
        '<p class="muted">Add an LPG connection and a cylinder first.</p>') + '</section>';

    out += '<section class="mt12" aria-labelledby="gas-lpg-h"><h2 id="gas-lpg-h" class="display-sm">LPG connections and cylinders</h2>' +
      (st.connections.length ? st.connections.map(function (c) { return connectionCard(st, c); }).join('') : '<p class="muted">No LPG connection yet. Add one to start tracking cylinders.</p>') +
      '<details class="card mt12"><summary>Add an LPG connection</summary>' +
      '<form id="form-gas-lpg-new" data-household="' + esc(hid) + '" class="mt8" novalidate>' +
      field('ln', 'nickname', 'Nickname', { required: true, maxlength: 60, placeholder: 'Kitchen LPG' }) +
      field('ln', 'provider', 'Provider or distributor', { maxlength: 80 }) +
      field('ln', 'consumer_number', 'Consumer number (kept confidential)', { hint: 'Shown only to managers, and only when asked.' }) +
      field('ln', 'connection_type', 'Type', { select: options(G.CONNECTION_TYPES, 'domestic') }) +
      field('ln', 'delivery_location', 'Delivery location (optional)', { maxlength: 160 }) +
      field('ln', 'activated_on', 'Activation date (optional)', { type: 'date' }) +
      field('ln', 'notes', 'Notes (optional)', { textarea: true, maxlength: 500 }) +
      submitRow('Save connection') + '</form></details></section>';

    out += '<section class="mt12" aria-labelledby="gas-hist-h"><h2 id="gas-hist-h" class="display-sm">Refill history</h2>' + refillHistory(st) + '</section>';

    out += '<section class="mt12" aria-labelledby="gas-trend-h"><h2 id="gas-trend-h" class="display-sm">Price and trends</h2>' + trendsHtml(st, price) + '</section>';

    out += '<section class="mt12" aria-labelledby="gas-png-h"><h2 id="gas-png-h" class="display-sm">Piped gas (PNG)</h2>' + pngSection(st) +
      '<details class="card mt12"><summary>Add a piped gas account</summary>' +
      '<form id="form-gas-png-new" data-household="' + esc(hid) + '" class="mt8" novalidate>' +
      field('pn', 'nickname', 'Nickname', { required: true, maxlength: 60, placeholder: 'Main meter' }) +
      field('pn', 'provider', 'Provider', { maxlength: 80 }) +
      field('pn', 'consumer_number', 'Consumer number (kept confidential, optional)') +
      field('pn', 'meter_id', 'Meter ID (optional)', { maxlength: 40 }) +
      field('pn', 'connection_on', 'Connection date (optional)', { type: 'date' }) +
      field('pn', 'billing_frequency', 'Billing frequency', { select: options(G.BILLING, 'monthly') }) +
      field('pn', 'notes', 'Notes (optional)', { textarea: true, maxlength: 500 }) +
      submitRow('Save piped gas account') + '</form></details></section>';
    return out;
  };

  function trendsHtml(st, price) {
    if (!price.rows.length) return '<p class="muted">No refills yet. Price history is built only from the refills you record.</p>';
    var lines = [];
    if (price.latest && price.previous) {
      var up = price.changeC > 0;
      lines.push('<p>Latest ' + esc(price.basis) + ': ' + esc(price.latest.currency) + ' ' + V.fromCents(price.basis === 'per kg' ? price.latest.perKgC : price.latest.priceC) +
        ' against ' + esc(price.previous.currency) + ' ' + V.fromCents(price.basis === 'per kg' ? price.previous.perKgC : price.previous.priceC) + ' before (' +
        (up ? '+' : '') + V.fromCents(price.changeC) + (price.changePct !== null ? ', ' + (price.changePct > 0 ? '+' : '') + price.changePct + '%' : '') + ').</p>');
    } else if (price.latest) {
      lines.push('<p class="muted">One refill so far, so there is no change to compare yet.</p>');
    }
    if (price.deliveryChanges.length) {
      var last = price.deliveryChanges[price.deliveryChanges.length - 1];
      lines.push('<p>Delivery charge changed on ' + esc(last.on) + ': ' + V.fromCents(last.from) + ' to ' + V.fromCents(last.to) + '.</p>');
    }
    if (price.providers.length) {
      lines.push('<p>Provider comparison (latest refill from each):</p><ul>' + price.providers.map(function (p) {
        return '<li>' + esc(p.distributor) + ': ' + esc(p.on) + ' · ' + V.fromCents(p.priceC) + (p.perKgC !== null ? ' · ' + V.fromCents(p.perKgC) + ' per kg' : '') + '</li>';
      }).join('') + '</ul>');
    }
    var spend = G.spendBy(st.refills, 'cylinder_id', yearStart(), today());
    if (spend.length) {
      lines.push('<p>Spend this year by cylinder (refills recorded, excluding archived):</p><ul>' + spend.map(function (g) {
        var c = byId(st.cylinders, g.id);
        return '<li>' + esc(c ? c.nickname : 'Cylinder') + ': ' + esc(g.currency) + ' ' + V.fromCents(g.cents) + ' over ' + g.count + ' refill' + (g.count === 1 ? '' : 's') + '</li>';
      }).join('') + '</ul>');
    }
    return lines.join('');
  }

  /* ---------- actions and submissions ---------- */
  Y.gasAction = function (name, el) {
    var id = el.getAttribute('data-id');
    var done = function () { reloadGas(); };
    var fail = function (err) { Y.flash(err.message); };
    if (name === 'gas-refill-archive') {
      return Y.cloud.rpc('set_lpg_refill_archived', { p_refill: id, p_archived: el.getAttribute('data-archive') === 'true' }).then(done, fail);
    }
    if (name === 'gas-lpg-status') {
      return Y.cloud.rpc('set_lpg_connection_status', { p_connection: id, p_status: el.getAttribute('data-status') }).then(done, fail);
    }
    if (name === 'gas-cylinder-status') {
      return Y.cloud.rpc('set_lpg_cylinder_status', { p_cylinder: id, p_status: el.getAttribute('data-status') }).then(done, fail);
    }
    if (name === 'gas-png-status') {
      return Y.cloud.rpc('set_png_connection_status', { p_connection: id, p_status: el.getAttribute('data-status') }).then(done, fail);
    }
    if (name === 'gas-png-reading-archive') {
      return Y.cloud.rpc('set_png_reading_archived', { p_reading: id, p_archived: el.getAttribute('data-archive') === 'true' }).then(done, fail);
    }
    if (name === 'gas-reveal') {
      return Y.cloud.rpc('reveal_gas_consumer_number', { p_kind: el.getAttribute('data-kind'), p_connection: id }).then(function (num) {
        Y.flash('Consumer number: ' + num + ' (this reveal is recorded in the audit trail)');
      }, fail);
    }
  };

  Y.submitGas = function (form, message, setError) {
    var hid = form.getAttribute('data-household'), id = form.id, st = Y.gasState;
    var fn, args;
    if (id === 'form-gas-filter') {
      var f = vals(form, ['q', 'connection', 'cylinder', 'from', 'to']);
      UI.hist = { q: f.q, connection: f.connection, cylinder: f.cylinder, from: f.from, to: f.to, archived: !!form.querySelector('[name="archived"]').checked };
      Y.route();
      return null;
    }
    if (!st || st.hid !== hid) return message(form, 'error', 'The gas records are still loading. Try again in a moment.'), null;

    if (id === 'form-gas-lpg-new') {
      var ln = vals(form, ['nickname', 'provider', 'consumer_number', 'connection_type', 'delivery_location', 'activated_on', 'notes']);
      if (!ln.nickname.trim()) return fxShow(form, setError, fieldId('ln', 'nickname'), 'Give the connection a nickname.'), null;
      fn = 'add_lpg_connection'; args = { p_household: hid, p_details: ln };
    } else if (id.indexOf('form-gas-cylinder-') === 0) {
      var connId = id.slice('form-gas-cylinder-'.length), cy = vals(form, ['nickname', 'size_value', 'size_unit', 'cylinder_type', 'gas_type', 'ownership', 'serial', 'notes']);
      if (!cy.nickname.trim()) return fxShow(form, setError, fieldId('cy-' + connId, 'nickname'), 'Give the cylinder a nickname.'), null;
      if (cy.size_value && !/^\d{1,5}(\.\d{1,2})?$/.test(cy.size_value.trim())) return fxShow(form, setError, fieldId('cy-' + connId, 'size_value'), 'Enter the cylinder size as a number greater than zero.'), null;
      fn = 'add_lpg_cylinder'; args = { p_connection: connId, p_details: cy };
    } else if (id === 'form-gas-refill-new' || id.indexOf('form-gas-refill-edit-') === 0) {
      var isNew = id === 'form-gas-refill-new', pre = isNew ? 'rn' : 're-' + form.getAttribute('data-refill');
      var names = ['refill_on', 'quantity', 'quantity_unit', 'refill_price', 'delivery_charge', 'additional_charges', 'discount', 'total_paid', 'difference_note', 'distributor', 'payment_method', 'delivery_mode', 'receipt_ref', 'notes'];
      var rv = vals(form, names);
      var cylId = null, acc = null;
      if (isNew) {
        var sel = vals(form, ['connection', 'cylinder', 'account']);
        cylId = sel.cylinder; acc = sel.account;
        if (!sel.connection) return fxShow(form, setError, fieldId(pre, 'connection'), 'Choose a connection.'), null;
        if (!cylId) return fxShow(form, setError, fieldId(pre, 'cylinder'), 'Choose a cylinder.'), null;
        if (!acc) return fxShow(form, setError, fieldId(pre, 'account'), 'Choose the account it was paid from.'), null;
      } else {
        cylId = (byId(st.refills, form.getAttribute('data-refill')) || {}).cylinder_id;
      }
      var cyl = byId(st.cylinders, cylId);
      var res = G.refillEntry(rv, { today: today(), cylinderSize: sizeOf(cyl) });
      if (res.error) return fxShow(form, setError, fieldId(pre, res.error.field), res.error.text), null;
      if (isNew) {
        var fp = JSON.stringify(res.details) + '|' + acc + '|' + cylId;
        if (keyState.fp !== fp) keyState = { fp: fp, key: newKey() };
        fn = 'add_lpg_refill'; args = { p_cylinder: cylId, p_account: acc, p_transaction: null, p_details: res.details, p_client_key: keyState.key };
      } else {
        fn = 'update_lpg_refill'; args = { p_refill: form.getAttribute('data-refill'), p_details: res.details };
      }
    } else if (id.indexOf('form-gas-png-new') === 0) {
      var pn = vals(form, ['nickname', 'provider', 'consumer_number', 'meter_id', 'connection_on', 'billing_frequency', 'notes']);
      if (!pn.nickname.trim()) return fxShow(form, setError, fieldId('pn', 'nickname'), 'Give the account a nickname.'), null;
      fn = 'add_png_connection'; args = { p_household: hid, p_details: pn };
    } else if (id.indexOf('form-gas-png-reading-') === 0) {
      var pcId = id.slice('form-gas-png-reading-'.length), pp = 'pr-' + pcId;
      var pv = vals(form, ['read_on', 'previous_reading', 'current_reading', 'reading_unit', 'unit_price', 'fixed_charges', 'taxes', 'discounts', 'bill_amount', 'payment_date', 'notes', 'account']);
      var pc = byId(st.pngConnections, pcId);
      var pres = G.pngEntry(pv, {
        today: today(), connectionOn: pc ? pc.connection_on : null, editingId: null,
        readings: st.readings.filter(function (r) { return r.connection_id === pcId; })
      });
      if (pres.error) return fxShow(form, setError, fieldId(pp, pres.error.field), pres.error.text), null;
      var pa = pv.account || null;
      if (pres.details.bill_amount && !pa) return fxShow(form, setError, fieldId(pp, 'account'), 'Choose the account the bill was paid from.'), null;
      var pfp = JSON.stringify(pres.details) + '|' + pa + '|' + pcId;
      if (keyState.fp !== pfp) keyState = { fp: pfp, key: newKey() };
      fn = 'add_png_reading'; args = { p_connection: pcId, p_account: pa, p_details: pres.details, p_client_key: keyState.key };
    } else {
      return null;
    }

    fxBusy(form, true);
    return Y.cloud.rpc(fn, args).then(function () {
      keyState = { fp: '', key: '' };
      reloadGas();
    }, function (err) { fxBusy(form, false); message(form, 'error', err.message); });
  };
})();
