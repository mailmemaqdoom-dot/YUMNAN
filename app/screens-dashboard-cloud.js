/* YUMNAN household dashboard screen (cloud). Reads one database function, dashboard_summary, which computes every figure
   from the records. This file only loads, arranges and explains them (app/dashboard-cloud.js holds the calculations). */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, D = Y.dashModel;
  var S = (Y.screens = Y.screens || {});

  var state = {};

  function esc(x) { return E(x === null || x === undefined ? '' : String(x)); }
  function money(minor, cur) { return esc(Y.moneyIn(minor, cur)); }
  function prefsKey(hid) { return 'yumnan.dashboard.' + hid; }
  function readPrefs(hid) {
    try { return D.cleanPrefs(JSON.parse(window.localStorage.getItem(prefsKey(hid)) || 'null')); } catch (e) { return D.defaultPrefs(); }
  }
  function writePrefs(hid, prefs) {
    try { window.localStorage.setItem(prefsKey(hid), JSON.stringify(prefs)); } catch (e) { /* storage unavailable: the choice applies to this view only */ }
  }

  /* Loads the summary for one period. The period is resolved in the household's timezone: if the server's date differs
     from the device's, the period is resolved again with the server's date. */
  function load(hid, key, prefs, custom) {
    var st = state[hid] = { hid: hid, key: key, loading: true, ready: false, error: null };
    var today = Y.isoToday();
    function run(day) {
      var rr = D.resolvePeriod(prefs.period, day, custom);
      if (!rr.ok) return Promise.reject(new Error(rr.error));
      return Y.cloud.rpc('dashboard_summary', { p_household: hid, p_from: rr.from, p_to: rr.to })
        .then(function (s) { return { s: s, rr: rr }; });
    }
    run(today).then(function (x) {
      if (x.s && x.s.today && x.s.today !== today) return run(x.s.today);
      return x;
    }).then(function (x) {
      st.summary = x.s; st.period = x.rr; st.error = null;
    }).catch(function (err) {
      st.error = (err && err.message) || 'Could not load the dashboard for this household.';
    }).then(function () { st.loading = false; st.ready = true; Y.route(); });
    return st;
  }

  function currentKey(prefs, custom) {
    return prefs.period + '|' + (custom ? custom.from + '|' + custom.to : '');
  }

  function table(headers, rows) {
    if (!rows.length) return '<p class="muted">Nothing recorded for this period.</p>';
    return '<div class="veh-table-wrap"><table class="veh-table"><thead><tr>' + headers.map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function section(id, title, body, note) {
    return '<section class="card mt12" aria-labelledby="dash-' + id + '-h"><h2 id="dash-' + id + '-h" class="display-sm">' + esc(title) + '</h2>' +
      (note ? '<p class="small muted">' + esc(note) + '</p>' : '') + body + '</section>';
  }
  function perCurrency(obj, fmt) {
    var keys = Object.keys(obj).sort();
    if (!keys.length) return '<p class="muted">Nothing recorded for this period.</p>';
    return '<ul class="plain">' + keys.map(function (c) { return '<li><strong>' + esc(c) + '</strong> · ' + fmt(obj[c], c) + '</li>'; }).join('') + '</ul>';
  }

  /* ---------- sections ---------- */
  function overviewHtml(sum) {
    var flows = D.flowTotals(sum);
    if (!flows.length) return '<p class="muted">No income or spending was recorded in this period.</p>';
    return table(['Currency', 'Income received', 'Spent', 'Net', 'Records'], flows.map(function (f) {
      return [esc(f.currency), money(f.income, f.currency), money(f.expense, f.currency), money(f.net, f.currency), esc(f.sample)];
    })) + '<p class="small muted">Amounts are kept in each currency. Nothing is converted between currencies.</p>';
  }
  function cashHtml(sum) {
    var c = D.cashByCurrency(sum);
    var rows = (sum.accounts || []).filter(function (a) { return !a.archived; });
    if (!rows.length) return '<p class="muted">No accounts yet. Add an account to see its balance.</p>';
    return table(['Account', 'Currency', 'Balance at period end'], rows.map(function (a) {
      return [esc(a.name), esc(a.currency), money(a.balance_minor, a.currency)];
    })) + '<p class="small muted">Computed from the opening balance and the ledger. It is not reconciled with your bank.' +
      (c.mismatchedRows ? ' ' + c.mismatchedRows + ' transaction(s) in a different currency from their account are left out.' : '') + '</p>';
  }
  function netWorthHtml(sum) {
    var nw = D.netWorth(sum);
    var keys = Object.keys(nw).sort();
    if (!keys.length) return '<p class="muted">No assets or liabilities recorded yet.</p>';
    return table(['Currency', 'Assets', 'Liabilities', 'Net worth'], keys.map(function (c) {
      return [esc(c), money(nw[c].assets, c), money(nw[c].liabilities, c), money(nw[c].net, c)];
    })) + '<p class="small muted">Net worth is assets minus liabilities, per currency. Vehicle loans are counted once, under liabilities.</p>';
  }
  function flowsHtml(sum) {
    var mains = {};
    (sum.categories || []).forEach(function (c) {
      var k = c.currency + '|' + c.main;
      mains[k] = mains[k] || { currency: c.currency, main: c.main, total: 0, subs: [] };
      mains[k].total += c.minor;
      if (c.sub) mains[k].subs.push(c);
    });
    var keys = Object.keys(mains).sort();
    if (!keys.length) return '<p class="muted">No spending recorded in this period.</p>';
    return keys.map(function (k) {
      var m = mains[k];
      var subs = m.subs.length ? '<ul class="plain">' + m.subs.map(function (s) { return '<li>' + esc(s.sub) + ' · ' + money(s.minor, s.currency) + '</li>'; }).join('') + '</ul>' : '';
      return '<details><summary>' + esc(m.main) + ' · ' + money(m.total, m.currency) + '</summary>' + subs + '</details>';
    }).join('') + '<p class="small muted">Each expense is counted once, under its category.</p>';
  }
  function operatingHtml(sum) {
    var ops = D.operatingCosts(sum);
    var keys = Object.keys(ops).sort();
    if (!keys.length) return '<p class="muted">No spending recorded in this period.</p>';
    return table(['Currency', 'Operating costs', 'Savings and investments'], keys.map(function (c) {
      return [esc(c), money(ops[c].operating, c), money(ops[c].savings, c)];
    })) + '<p class="small muted">Operating costs are spending outside Savings and Investments. Savings are shown separately, not as spending.</p>';
  }
  function savingsHtml(sum, months) {
    var goals = D.goalsView(sum);
    var goalsHtml = goals.length ? table(['Goal', 'Saved (recorded)', 'Target', 'Progress'], goals.map(function (g) {
      return [esc(g.name), money(g.saved, g.currency), money(g.target, g.currency), esc(g.percent + '%') + (g.reached ? ' · reached' : '')];
    })) : '<p class="muted">No savings goals yet.</p>';
    var pva = D.plannedVsActual(sum, months);
    var pvaKeys = Object.keys(pva).sort();
    var pvaHtml = pvaKeys.length ? table(['Currency', 'Planned income (plan)', 'Income received (actual)'], pvaKeys.map(function (c) {
      return [esc(c), money(pva[c].planned, c), money(pva[c].actual, c)];
    })) : '<p class="muted">No income sources planned yet.</p>';
    return goalsHtml + '<h3 class="h-card-title mt12">Planned against actual income</h3>' + pvaHtml +
      '<p class="small muted">Goal progress is the amount recorded against each goal. It is not a transfer from the ledger. The planned figure is your monthly plan multiplied by the months in this period.</p>';
  }
  function vehiclesHtml(sum) {
    var v = D.vehicleSpend(sum);
    var spend = perCurrency(v.fuel, function (m, c) { return 'fuel ' + money(m, c); });
    var other = perCurrency(v.other, function (m, c) { return 'other vehicle costs ' + money(m, c); });
    var today = sum.today;
    var rems = (sum.reminders || []).map(function (r) {
      var st = D.reminderStatus(r, today);
      return '<li>' + esc(r.vehicle) + ' · ' + esc(r.title) + ' · ' + esc(st === 'overdue' ? 'overdue' : st === 'coming' ? 'coming up' : 'later') +
        (r.due_on ? ' · due ' + esc(r.due_on) : '') + '</li>';
    });
    return '<p class="small"><strong>Vehicle spend (included in the totals above)</strong></p>' + spend + other +
      '<p class="small"><strong>Service reminders</strong></p>' + (rems.length ? '<ul class="plain">' + rems.join('') + '</ul>' : '<p class="muted">No open reminders.</p>') +
      '<p class="small muted">Mileage shown in the Fuel tab uses measured distances only. Estimates are never shown as measured.</p>';
  }
  function gasHtml(sum) {
    var g = D.gasSpend(sum);
    return '<p class="small"><strong>LPG</strong></p>' + perCurrency(g.lpg, function (m, c) { return money(m, c); }) +
      '<p class="small"><strong>Piped gas (PNG)</strong></p>' + perCurrency(g.png, function (m, c) { return money(m, c); }) +
      '<p class="small muted">LPG and piped gas are kept apart. Their units are never added together. Amounts are actual spend from linked expenses.</p>';
  }
  function requestsHtml(sum) {
    var r = D.requestTotals(sum);
    var rows = ['pending', 'approved', 'declined'].map(function (s) {
      var keys = Object.keys(r[s]).sort();
      return '<li>' + esc(s[0].toUpperCase() + s.slice(1)) + ': ' + (keys.length ? keys.map(function (c) { return money(r[s][c], c); }).join(' · ') : 'none') + '</li>';
    });
    return '<ul class="plain">' + rows.join('') + '</ul><p class="small muted">An approved request is a settlement between members, not an expense. It is not counted in spending.</p>';
  }
  function attentionHtml(sum, hid, prefs) {
    var items = D.applyDismissals(D.attention(sum, sum.today), prefs.dismissed);
    if (!items.length) return '<p class="muted">Nothing needs attention right now.</p>';
    var order = { needs: 0, coming: 1, info: 2 };
    items.sort(function (a, b) { return order[a.level] - order[b.level]; });
    return '<ul class="plain">' + items.map(function (it) {
      var label = it.level === 'needs' ? 'Needs attention' : it.level === 'coming' ? 'Coming up' : 'For information';
      var btn = it.dismissable ? ' <button class="btn btn-secondary btn-small" type="button" data-action="dash-dismiss" data-key="' + esc(it.key) + '" data-id="' + esc(hid) + '">Dismiss</button>' : '';
      return '<li><strong>' + esc(label) + '</strong> · ' + esc(it.text) + btn + '</li>';
    }).join('') + '</ul><p class="small muted">Overdue items cannot be dismissed.</p>';
  }
  function insightsHtml(sum, periodLabel) {
    var list = D.insights(sum, periodLabel);
    if (!list.length) return '<p class="muted">No insights for this period yet.</p>';
    return '<ul class="plain">' + list.map(function (i) {
      return '<li>' + esc(i.text) + ' <span class="small muted">(' + esc(i.period) + ', from ' + esc(i.sample) + ' records)</span></li>';
    }).join('') + '</ul>';
  }
  function configHtml(hid, prefs) {
    var boxes = D.SECTIONS.filter(function (s) { return s !== 'attention'; }).map(function (s) {
      return '<label class="check"><input type="checkbox" name="show" value="' + esc(s) + '"' + (prefs.hidden.indexOf(s) < 0 ? ' checked' : '') + '> ' + esc(s) + '</label>';
    }).join('');
    return '<form id="form-dash-prefs" data-household="' + esc(hid) + '" class="mt8" novalidate><fieldset><legend class="small">Sections to show</legend>' + boxes + '</fieldset>' +
      '<p class="form-message" id="form-message" role="status"></p><button class="btn btn-primary" type="submit">Save view</button></form>' +
      '<p class="small muted">These choices are kept in this browser only. They do not change any financial record.</p>';
  }

  S.cloudDashboard = function (ctx) {
    var hid = ctx.id, params = ctx.params || {};
    var prefs = readPrefs(hid);
    if (params.period && D.PERIODS.some(function (p) { return p[0] === params.period; })) prefs.period = params.period;
    var custom = prefs.period === 'custom' ? { from: params.from || '', to: params.to || '' } : null;
    var key = currentKey(prefs, custom);
    var st = state[hid];
    if (!st || st.key !== key) st = load(hid, key, prefs, custom);

    var back = '<p class="small"><a href="#/cloud/household/' + esc(hid) + '">← Household</a></p>';
    var nav = '<nav class="dash-periods" aria-label="Period">' + D.PERIODS.filter(function (p) { return p[0] !== 'custom'; }).map(function (p) {
      return '<a class="chip-btn" href="#/cloud/household/' + esc(hid) + '/dashboard?period=' + esc(p[0]) + '"' + (prefs.period === p[0] ? ' aria-current="page"' : '') + '>' + esc(p[1]) + '</a>';
    }).join('') + '</nav>';
    var today = Y.isoToday();
    var customForm = '<form id="form-dash-custom" data-household="' + esc(hid) + '" class="mt8" novalidate>' +
      '<div class="field"><label for="dash-from">From</label><input class="input" type="date" id="dash-from" name="from" max="' + esc(today) + '" value="' + esc(params.from || '') + '"></div>' +
      '<div class="field"><label for="dash-to">To</label><input class="input" type="date" id="dash-to" name="to" max="' + esc(today) + '" value="' + esc(params.to || '') + '"></div>' +
      '<p class="form-message" id="form-message" role="status"></p><button class="btn btn-secondary" type="submit">Show custom period</button></form>';
    var head = back + '<h1 class="display">Household dashboard</h1>' +
      '<p class="lede">Every figure is worked out from your records. Totals are kept per currency, and nothing is converted.</p>' + nav +
      '<details class="mt8"><summary>Custom period</summary>' + customForm + '</details>';

    if (st.loading) return head + '<p class="muted" role="status">Working out the figures…</p>';
    if (st.error) return head + '<p class="error" role="alert">' + esc(st.error) + '</p>';

    var sum = st.summary, per = st.period;
    var hasRecords = (sum.flows || []).length || (sum.accounts || []).length || (sum.assets || []).length ||
      (sum.liabilities || []).length || (sum.goals || []).length || (sum.reminders || []).length;
    if (!hasRecords) {
      return head + '<section class="card dash-empty" aria-labelledby="dash-empty-h"><h2 id="dash-empty-h" class="h-card-title">Your household overview</h2>' +
        '<p>This page brings together money coming in and going out, what you have saved, and your household records. It fills in as you add them.</p>' +
        '<p class="small muted">Start with an account, then record a transaction. Nothing here is required, and you can come back at any time.</p>' +
        '<p><a class="btn btn-primary" href="#/cloud/household/' + esc(hid) + '">Add an account or transaction</a></p></section>';
    }
    var rec = D.reconcile(sum);
    var out = head + '<p class="small muted">Period: ' + esc(per.label) + ' (' + esc(per.from) + ' to ' + esc(per.to) + ', ' + esc(sum.timezone) + ' time).</p>';
    out += rec.ok ? '<p class="small">Category totals agree with the ledger.</p>' :
      '<p class="error" role="alert">Category totals do not agree with the ledger for this period. Check the transactions before relying on these figures.</p>';

    var sections = {
      attention: function () { return section('attention', 'Attention', attentionHtml(sum, hid, prefs)); },
      overview: function () { return section('overview', 'Income and spending', overviewHtml(sum)); },
      cash: function () { return section('cash', 'Cash and accounts', cashHtml(sum)); },
      networth: function () { return section('networth', 'Assets, liabilities and net worth', netWorthHtml(sum)); },
      flows: function () { return section('flows', 'Spending by category', flowsHtml(sum), 'Open a category to see its parts.'); },
      operating: function () { return section('operating', 'Household operating costs', operatingHtml(sum)); },
      savings: function () { return section('savings', 'Savings and goals', savingsHtml(sum, D.monthsSpanned(per.from, per.to))); },
      vehicles: function () { return section('vehicles', 'Vehicles and transport', vehiclesHtml(sum)); },
      gas: function () { return section('gas', 'Household gas', gasHtml(sum)); },
      requests: function () { return section('requests', 'Money requests and settlements', requestsHtml(sum)); },
      insights: function () { return section('insights', 'Insights', insightsHtml(sum, per.label), 'Each insight states its period and how many records it uses.'); }
    };
    var order = ['attention', 'overview', 'cash', 'networth', 'flows', 'operating', 'savings', 'vehicles', 'gas', 'requests', 'insights'];
    order.forEach(function (s) {
      if (s === 'attention' || prefs.hidden.indexOf(s) < 0) out += sections[s]();
    });
    out += '<section class="card mt12" aria-labelledby="dash-config-h"><h2 id="dash-config-h" class="display-sm">Dashboard view</h2>' + configHtml(hid, prefs) + '</section>';
    return out;
  };

  /* Actions and forms. */
  Y.dashAction = function (name, el) {
    if (name === 'dash-dismiss') {
      var hid = el.getAttribute('data-id'), key = el.getAttribute('data-key');
      var prefs = readPrefs(hid);
      if (prefs.dismissed.indexOf(key) < 0) prefs.dismissed.push(key);
      writePrefs(hid, prefs);
      Y.route();
    }
  };
  Y.submitDashCustom = function (form, message, setError) {
    var hid = form.getAttribute('data-household');
    var from = form.querySelector('[name="from"]').value, to = form.querySelector('[name="to"]').value;
    var r = D.resolvePeriod('custom', Y.isoToday(), { from: from, to: to });
    if (!r.ok) { if (setError) setError(form, 'dash-from', r.error); return; }
    window.location.hash = '#/cloud/household/' + hid + '/dashboard?period=custom&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to);
  };
  Y.submitDashPrefs = function (form, message) {
    var hid = form.getAttribute('data-household');
    var prefs = readPrefs(hid);
    var shown = Array.prototype.map.call(form.querySelectorAll('input[name="show"]:checked'), function (x) { return x.value; });
    prefs.hidden = D.SECTIONS.filter(function (s) { return s !== 'attention' && shown.indexOf(s) < 0; });
    writePrefs(hid, prefs);
    if (message) message.textContent = 'View saved in this browser.';
    Y.route();
  };
})();
