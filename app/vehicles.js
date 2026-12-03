/* YUMNAN vehicle logic: reminder and expiry status, money totals in whole paise, search and filters,
   and validated database payloads. Pure functions only: no DOM and no network. The database validates everything again.
   Reminders use dates and odometer readings that the household enters. No service intervals are assumed. */
(function () {
  'use strict';
  var Y = (window.YUMNAN = window.YUMNAN || {});
  var V = (Y.vehicles = {});

  /* How far ahead a dated document or reminder is flagged as due soon. This is a notice window, not a service interval. */
  var EXPIRY_LEAD_DAYS = 30;
  var RANK = { completed: 0, upcoming: 1, due_soon: 2, overdue: 3 };
  var STATUS_LABEL = { completed: 'Completed', upcoming: 'Upcoming', due_soon: 'Due soon', overdue: 'Overdue' };

  V.VEHICLE_TYPES = { car: 'Car', motorcycle: 'Motorcycle', scooter: 'Scooter', bicycle: 'Bicycle', electric_vehicle: 'Electric vehicle', commercial: 'Commercial', other: 'Other' };
  V.FUEL_TYPES = { petrol: 'Petrol', diesel: 'Diesel', cng: 'CNG', lpg: 'LPG', electric: 'Electric', hybrid: 'Hybrid', other: 'Other' };
  V.OWNERSHIP = { owned: 'Owned', financed: 'Financed', leased: 'Leased', company: 'Company', other: 'Other' };
  V.CONDITIONS = { new: 'New', used: 'Used' };
  V.TRANSMISSIONS = { manual: 'Manual', automatic: 'Automatic', cvt: 'CVT', not_applicable: 'Not applicable' };
  V.ODOMETER_UNITS = { km: 'Kilometres', mi: 'Miles' };
  V.DOC_TYPES = { registration: 'Registration certificate', insurance: 'Insurance', puc: 'Pollution certificate', driving: 'Driving licence', warranty: 'Warranty', service_invoice: 'Service invoice', purchase_invoice: 'Purchase invoice', loan: 'Loan papers', other: 'Other' };
  V.MAINT_CATEGORIES = { periodic_service: 'Periodic service', engine_oil: 'Engine oil', oil_filter: 'Oil filter', air_filter: 'Air filter', ac_service: 'AC service', brake_service: 'Brake service', brake_pads: 'Brake pads', tyre_replacement: 'Tyre replacement', tyre_rotation: 'Tyre rotation', alignment_balancing: 'Alignment and balancing', battery: 'Battery', suspension: 'Suspension', clutch: 'Clutch', electrical_repair: 'Electrical repair', mechanical_repair: 'Mechanical repair', accident_repair: 'Accident repair', washing_detailing: 'Washing and detailing', inspection: 'Inspection', other: 'Other' };
  V.REMINDER_TYPES = { service: 'Service', oil_change: 'Oil change', tyre: 'Tyre', brake: 'Brake', custom: 'Custom' };
  V.EXPENSE_ROLES = { insurance: 'Insurance', registration: 'Registration', parking: 'Parking', toll: 'Toll', washing: 'Washing', fuel: 'Fuel', other: 'Other' };
  V.PAYMENTS = { cash: 'Cash', upi: 'UPI', debit_card: 'Debit card', credit_card: 'Credit card', bank_transfer: 'Bank transfer', other: 'Other' };
  V.EXPIRY_FIELDS = [['insurance_expires', 'Insurance'], ['registration_expires', 'Registration'], ['puc_expires', 'Pollution certificate'], ['warranty_expires', 'Warranty']];
  V.STATUS_LABEL = STATUS_LABEL;
  V.EXPIRY_LEAD_DAYS = EXPIRY_LEAD_DAYS;

  /* ---------- dates ---------- */
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function utc(iso) { var p = iso.split('-'); return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])); }
  V.validDate = function (s) {
    if (!DATE_RE.test(s)) return false;
    var p = s.split('-'), d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
    return d.getUTCFullYear() === Number(p[0]) && d.getUTCMonth() === Number(p[1]) - 1 && d.getUTCDate() === Number(p[2]);
  };
  /* Whole days from one ISO date to another. Negative when `to` is earlier. */
  V.dayDiff = function (from, to) { return Math.round((utc(to) - utc(from)) / 86400000); };
  /* An ISO date moved by n days, computed in UTC so no local time zone can shift it. */
  V.addDays = function (iso, n) {
    var t = new Date(utc(iso) + n * 86400000);
    return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0') + '-' + String(t.getUTCDate()).padStart(2, '0');
  };
  /* Local calendar date as YYYY-MM-DD. Accepts a Date so the logic can be tested with fixed dates. */
  V.isoDate = function (d) {
    var t = d || new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  };

  /* ---------- reminder and expiry status ---------- */
  function worst(states) {
    return states.reduce(function (a, b) { return RANK[b] > RANK[a] ? b : a; }, 'upcoming');
  }
  function hasValue(x) { return x !== null && x !== undefined && x !== ''; }

  /* A reminder is due by date, by odometer reading, or by both; the more urgent state wins.
     Without a current reading an odometer-only reminder cannot be judged, so it stays upcoming. */
  V.reminderStatus = function (r, ctx) {
    if (r.completed_on) return 'completed';
    var states = [];
    if (hasValue(r.due_on)) {
      var days = V.dayDiff(ctx.today, r.due_on);
      states.push(days < 0 ? 'overdue' : days <= Number(r.lead_days) ? 'due_soon' : 'upcoming');
    }
    if (hasValue(r.due_odometer) && hasValue(ctx.odometer)) {
      var km = Number(r.due_odometer) - Number(ctx.odometer);
      states.push(km <= 0 ? 'overdue' : km <= Number(r.lead_km) ? 'due_soon' : 'upcoming');
    }
    return states.length ? worst(states) : 'upcoming';
  };
  /* How far away a reminder is: days until the due date and kilometres until the due reading (null when unknown). */
  V.reminderRemaining = function (r, ctx) {
    return {
      days: hasValue(r.due_on) ? V.dayDiff(ctx.today, r.due_on) : null,
      km: hasValue(r.due_odometer) && hasValue(ctx.odometer) ? Number(r.due_odometer) - Number(ctx.odometer) : null
    };
  };
  /* Open reminders for one vehicle, most urgent first, then soonest. */
  V.openReminders = function (reminders, vehicleId, ctx) {
    return reminders.filter(function (r) { return r.vehicle_id === vehicleId && !r.archived && !r.completed_on; }).map(function (r) {
      var rem = V.reminderRemaining(r, ctx);
      return { reminder: r, status: V.reminderStatus(r, ctx), days: rem.days, km: rem.km };
    }).sort(function (a, b) {
      if (RANK[b.status] !== RANK[a.status]) return RANK[b.status] - RANK[a.status];
      var da = a.days === null ? Infinity : a.days, db = b.days === null ? Infinity : b.days;
      return da - db;
    });
  };
  V.expiryStatus = function (date, today) {
    if (!hasValue(date)) return null;
    var days = V.dayDiff(today, date);
    return days < 0 ? 'overdue' : days <= EXPIRY_LEAD_DAYS ? 'due_soon' : 'upcoming';
  };
  /* Dated items from a vehicle's profile (insurance, registration, pollution certificate, warranty), soonest first. */
  V.expiriesFor = function (vehicle, today) {
    return V.EXPIRY_FIELDS.filter(function (f) { return hasValue(vehicle[f[0]]); }).map(function (f) {
      return { key: f[0], label: f[1], date: vehicle[f[0]], status: V.expiryStatus(vehicle[f[0]], today), days: V.dayDiff(today, vehicle[f[0]]) };
    }).sort(function (a, b) { return a.days - b.days; });
  };

  /* ---------- money: whole paise, so totals never drift from floating-point rounding ---------- */
  V.toCents = function (s) {
    var v = String(s === null || s === undefined ? '' : s).trim();
    if (!v) return 0;
    var m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(v);
    return m ? Number(m[1]) * 100 + Number(((m[2] || '') + '00').slice(0, 2)) : NaN;
  };
  V.fromCents = function (c) {
    var a = Math.abs(c);
    return (c < 0 ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
  };
  /* Sums one amount column per currency. Returns { INR: cents, ... }. */
  V.sumByCurrency = function (rows, amountKey) {
    var out = {};
    rows.forEach(function (r) {
      var c = V.toCents(r[amountKey]);
      if (isNaN(c)) return;
      out[r.currency] = (out[r.currency] || 0) + c;
    });
    return out;
  };
  /* Text such as "INR 2350.00 · USD 10.00", currencies in alphabetical order. Empty when there is nothing to show. */
  V.totalsText = function (map) {
    return Object.keys(map).sort().map(function (k) { return k + ' ' + V.fromCents(map[k]); }).join(' · ');
  };
  /* Lifetime costs for one vehicle from the database totals, split by source so nothing is counted twice. */
  V.costSummary = function (totalRows, vehicleId) {
    var mine = totalRows.filter(function (t) { return t.vehicle_id === vehicleId; });
    return {
      maintenance: V.totalsText(V.sumByCurrency(mine.filter(function (t) { return t.source === 'maintenance'; }), 'total')),
      linked: V.totalsText(V.sumByCurrency(mine.filter(function (t) { return t.source === 'linked'; }), 'total'))
    };
  };

  /* ---------- search and filters ---------- */
  function norm(s) { return String(s === null || s === undefined ? '' : s).toLowerCase().trim(); }
  function matches(q, parts) {
    if (!q) return true;
    return parts.some(function (p) { return norm(p).indexOf(q) >= 0; });
  }
  V.filterVehicles = function (list, opts) {
    var q = norm(opts.q), status = opts.status || 'active';
    return list.filter(function (v) {
      if (status === 'active' && v.archived) return false;
      if (status === 'archived' && !v.archived) return false;
      return matches(q, [v.name, v.registration_number, v.manufacturer, v.model, V.VEHICLE_TYPES[v.vehicle_type]]);
    });
  };
  V.filterRecords = function (list, opts) {
    var q = norm(opts.q);
    return list.filter(function (r) {
      if (r.archived) return false;
      if (opts.category && r.category !== opts.category) return false;
      return matches(q, [r.provider, r.description, r.parts_replaced, V.MAINT_CATEGORIES[r.category]]);
    });
  };
  V.filterDocuments = function (list, opts) {
    var q = norm(opts.q);
    return list.filter(function (d) {
      if (d.archived) return false;
      return matches(q, [d.title, V.DOC_TYPES[d.doc_type], d.notes]);
    });
  };
  /* Reminders filtered by title and by status. The status is worked out with the same rule the list shows. */
  V.filterReminders = function (list, opts, ctx) {
    var q = norm(opts.q);
    return list.filter(function (r) {
      if (r.archived) return false;
      if (opts.status && V.reminderStatus(r, ctx) !== opts.status) return false;
      return matches(q, [r.title, V.REMINDER_TYPES[r.reminder_type]]);
    });
  };

  /* ---------- form payloads ---------- */
  var SPECS = {
    vehicle: [
      { key: 'name', kind: 'text', max: 60, required: true, label: 'Name' },
      { key: 'vehicle_type', kind: 'choice', choices: V.VEHICLE_TYPES, required: true, label: 'Vehicle type' },
      { key: 'registration_number', kind: 'reg', label: 'Registration number' },
      { key: 'manufacturer', kind: 'text', max: 60, label: 'Make' },
      { key: 'model', kind: 'text', max: 60, label: 'Model' },
      { key: 'variant', kind: 'text', max: 60, label: 'Variant' },
      { key: 'manufacture_year', kind: 'int', min: 1950, max: 2100, label: 'Manufacturing year' },
      { key: 'fuel_type', kind: 'choice', choices: V.FUEL_TYPES, label: 'Fuel type' },
      { key: 'transmission', kind: 'choice', choices: V.TRANSMISSIONS, label: 'Transmission' },
      { key: 'engine_cc', kind: 'int', min: 50, max: 10000, label: 'Engine capacity' },
      { key: 'battery_kwh', kind: 'decimal', label: 'Battery capacity' },
      { key: 'odometer_unit', kind: 'choice', choices: V.ODOMETER_UNITS, label: 'Odometer unit' },
      { key: 'current_odometer', kind: 'int', min: 0, max: 9999999, label: 'Current reading' },
      { key: 'purchase_date', kind: 'date', label: 'Purchase date' },
      { key: 'purchase_price', kind: 'money', label: 'Purchase price' },
      { key: 'purchase_condition', kind: 'choice', choices: V.CONDITIONS, label: 'Condition when bought' },
      { key: 'ownership', kind: 'choice', choices: V.OWNERSHIP, label: 'Ownership' },
      { key: 'loan_provider', kind: 'text', max: 80, label: 'Lender' },
      { key: 'loan_outstanding', kind: 'money', label: 'Loan outstanding' },
      { key: 'loan_emi', kind: 'money', label: 'Monthly instalment' },
      { key: 'insurance_provider', kind: 'text', max: 80, label: 'Insurer' },
      { key: 'insurance_policy', kind: 'text', max: 80, label: 'Policy number' },
      { key: 'insurance_expires', kind: 'date', label: 'Insurance expiry' },
      { key: 'registration_expires', kind: 'date', label: 'Registration expiry' },
      { key: 'puc_expires', kind: 'date', label: 'Pollution certificate expiry' },
      { key: 'warranty_expires', kind: 'date', label: 'Warranty expiry' },
      { key: 'extended_warranty', kind: 'text', max: 200, label: 'Extended warranty' },
      { key: 'notes', kind: 'text', max: 500, label: 'Notes' }
    ],
    maintenance: [
      { key: 'category', kind: 'choice', choices: V.MAINT_CATEGORIES, required: true, label: 'Service type' },
      { key: 'service_on', kind: 'date', required: true, label: 'Service date' },
      { key: 'odometer', kind: 'int', min: 0, max: 9999999, label: 'Odometer reading' },
      { key: 'provider', kind: 'text', max: 80, label: 'Garage or provider' },
      { key: 'description', kind: 'text', max: 300, label: 'What was done' },
      { key: 'parts_replaced', kind: 'text', max: 300, label: 'Parts replaced' },
      { key: 'labour_cost', kind: 'money', label: 'Labour' },
      { key: 'parts_cost', kind: 'money', label: 'Parts' },
      { key: 'other_charges', kind: 'money', label: 'Other charges' },
      { key: 'payment_method', kind: 'choice', choices: V.PAYMENTS, label: 'Payment method' },
      { key: 'warranty_text', kind: 'text', max: 200, label: 'Warranty on the work' },
      { key: 'next_service_on', kind: 'date', label: 'Next service date' },
      { key: 'next_service_odometer', kind: 'int', min: 0, max: 9999999, label: 'Next service reading' },
      { key: 'notes', kind: 'text', max: 500, label: 'Notes' }
    ],
    document: [
      { key: 'doc_type', kind: 'choice', choices: V.DOC_TYPES, required: true, label: 'Document type' },
      { key: 'title', kind: 'text', max: 120, required: true, label: 'Title' },
      { key: 'issued_on', kind: 'date', label: 'Issue date' },
      { key: 'expires_on', kind: 'date', label: 'Expiry date' },
      { key: 'notes', kind: 'text', max: 500, label: 'Notes' }
    ],
    reminder: [
      { key: 'reminder_type', kind: 'choice', choices: V.REMINDER_TYPES, required: true, label: 'Reminder type' },
      { key: 'title', kind: 'text', max: 120, required: true, label: 'Title' },
      { key: 'due_on', kind: 'date', label: 'Due date' },
      { key: 'due_odometer', kind: 'int', min: 0, max: 9999999, label: 'Due reading' },
      { key: 'lead_days', kind: 'int', min: 0, max: 365, label: 'Days of notice' },
      { key: 'lead_km', kind: 'int', min: 0, max: 20000, label: 'Kilometres of notice' }
    ]
  };
  V.SPECS = SPECS;

  function fail(field, text) { return { error: { field: field, text: text } }; }

  function checkField(s, v) {
    if (s.choices && !Object.prototype.hasOwnProperty.call(s.choices, v)) return 'Choose an option from the list.';
    switch (s.kind) {
      case 'text': return v.length > s.max ? s.label + ' should be ' + s.max + ' characters or fewer.' : null;
      case 'money': return /^\d{1,12}(\.\d{1,2})?$/.test(v) ? null : 'Enter an amount such as 150000 or 150000.50.';
      case 'decimal': return /^\d{1,4}(\.\d{1,2})?$/.test(v) && Number(v) > 0 ? null : 'Enter a number such as 2.5.';
      case 'int': return /^\d+$/.test(v) && Number(v) >= s.min && Number(v) <= s.max ? null : 'Enter a whole number from ' + s.min + ' to ' + s.max + '.';
      case 'date': return V.validDate(v) ? null : 'Choose a valid date.';
      case 'reg': return /^[A-Z0-9-]{3,20}$/.test(v) ? null : 'Use letters, numbers and hyphens only, 3 to 20 characters.';
      default: return null;
    }
  }

  /* Keeps only the keys the database accepts, trimmed, with blank optional fields left out (so an edit clears them). */
  function validate(raw, spec) {
    var out = {}, errors = null;
    spec.forEach(function (s) {
      var v = raw[s.key] === null || raw[s.key] === undefined ? '' : String(raw[s.key]).trim();
      if (s.kind === 'reg') v = v.replace(/\s+/g, '').toUpperCase();
      if (!v) {
        if (s.required && !errors) errors = fail(s.key, s.label + ' is required.');
        return;
      }
      var text = checkField(s, v);
      if (text && !errors) errors = fail(s.key, text);
      if (!text) out[s.key] = v;
    });
    return errors || { details: out };
  }

  V.vehicleDetails = function (raw, opts) {
    var res = validate(raw, SPECS.vehicle);
    if (res.error) return res;
    var d = res.details;
    if (d.purchase_date && opts && opts.today && d.purchase_date > opts.today) return fail('purchase_date', 'The purchase date cannot be in the future.');
    return res;
  };
  V.maintenanceDetails = function (raw, opts) {
    var res = validate(raw, SPECS.maintenance);
    if (res.error) return res;
    var d = res.details, today = opts && opts.today;
    if (today && d.service_on > V.addDays(today, 1)) return fail('service_on', 'The service date cannot be in the future.');
    if (d.next_service_on && d.next_service_on < d.service_on) return fail('next_service_on', 'The next service date cannot be before this service.');
    return res;
  };
  V.documentDetails = function (raw) {
    var res = validate(raw, SPECS.document);
    if (res.error) return res;
    var d = res.details;
    if (d.issued_on && d.expires_on && d.expires_on < d.issued_on) return fail('expires_on', 'The expiry date cannot be before the issue date.');
    return res;
  };
  V.reminderDetails = function (raw) {
    var res = validate(raw, SPECS.reminder);
    if (res.error) return res;
    var d = res.details;
    if (!d.due_on && !d.due_odometer) return fail('due_on', 'Set a due date, a due reading, or both.');
    return res;
  };
  /* Completing a reminder: the date must not be in the future. The reading and the linked service are optional. */
  V.completionValues = function (raw, today) {
    var date = String(raw.completed_on || '').trim();
    if (!V.validDate(date)) return fail('completed_on', 'Choose the date it was done.');
    if (today && date > today) return fail('completed_on', 'The date cannot be in the future.');
    var odo = String(raw.completed_odometer || '').trim();
    if (odo && !/^\d{1,7}$/.test(odo)) return fail('completed_odometer', 'Enter the reading as a whole number.');
    return { values: { completed_on: date, completed_odometer: odo || null } };
  };
  V.linkValues = function (raw) {
    var tx = String(raw.transaction || '').trim(), role = String(raw.role || '').trim();
    if (!tx) return fail('transaction', 'Choose the expense to link.');
    if (!Object.prototype.hasOwnProperty.call(V.EXPENSE_ROLES, role)) return fail('role', 'Choose what this expense was for.');
    return { values: { transaction: tx, role: role } };
  };

  /* Which transactions can still be linked: expenses not already tied to a service record or a vehicle cost. */
  V.linkableTransactions = function (transactions, links, records, currency) {
    var used = {};
    links.forEach(function (l) { if (!l.archived) used[l.transaction_id] = true; });
    records.forEach(function (r) { if (r.transaction_id && !r.archived) used[r.transaction_id] = true; });
    return transactions.filter(function (t) {
      if (t.kind !== 'expense' || used[t.id]) return false;
      return !currency || t.currency === currency;
    });
  };
})();
