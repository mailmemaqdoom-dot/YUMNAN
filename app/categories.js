/* YUMNAN categories: one centralised tree of expense groups and subcategories, plus category management and the
   searchable picker used when recording an entry.
   Rules:
   - Groups (top level) hold subcategories (one level below). Entries are recorded against either.
   - Ids are never changed. Names are unique among siblings, ignoring case and extra spaces.
   - Nothing is deleted. Archived categories stay on every past entry and remain readable in history; they are only
     hidden from pickers. Archiving a group hides its subcategories too.
   - Budgets and plans on a group count every subcategory beneath it.
   - Income categories are separate from expense groups. Transfers, assets and liabilities are not categories.
   Frontend demonstration, saved on this device. Not server-side and not a security boundary. */
(function () {
  'use strict';
  var Y = window.YUMNAN, E = Y.esc, S = Y.screens;

  // [group id, group name, subcategories]. Demonstration categories that already existed keep their ids and names;
  // LEGACY_SUBS places them under their group so nothing is duplicated.
  var TREE = [
    ['grp-food', 'Food & Groceries', ['Groceries', 'Vegetables', 'Fruits', 'Milk & dairy', 'Bread & bakery', 'Ration shop', 'Small grocery purchases', 'Pulses & grains', 'Spices & condiments', 'Meat & fish', 'Packaged food']],
    ['grp-outside', 'Food Outside', ['Eating out', 'Tea outside', 'Coffee outside', 'Snacks', 'Street food', 'Restaurant meal', 'Takeaway & delivery', 'Bakery treats', 'Cold drinks & juice']],
    ['grp-personal', 'Personal Care', ['Haircut', 'Shaving', 'Salon & beauty', 'Toiletries', 'Skincare', 'Cosmetics', 'Laundry & dry cleaning', 'Sanitary products', 'Spa & massage']],
    ['grp-household', 'Household', ['Household supplies', 'Cleaning products', 'Small household repairs', 'Home maintenance', 'Kitchen & utensils', 'Gas cylinder', 'Domestic help', 'Pest control']],
    ['grp-utilities', 'Utilities', ['Bills', 'Electricity', 'Water', 'Gas', 'Mobile recharge', 'Internet & broadband', 'Waste collection', 'Landline']],
    ['cat-transport', 'Transport', ['Auto fare', 'Bus fare', 'Train fare', 'Metro', 'Fuel', 'Parking', 'Tolls', 'Taxi & ride share', 'Vehicle service', 'Vehicle insurance']],
    ['grp-health', 'Healthcare', ['Medical', 'Doctor visit', 'Pharmacy & medicines', 'Diagnostics & lab tests', 'Dental', 'Eye care', 'Health insurance premium', 'Hospital', 'Medical equipment']],
    ['grp-kids', 'Children & Education', ['School fees', 'Tuition', 'Books & stationery', 'School uniform', 'School transport', 'Activities & classes', 'Exam fees', 'Childcare', 'Toys']],
    ['grp-clothing', 'Clothing & Footwear', ['Clothing', 'Footwear', 'Kids clothing', 'Tailoring & alterations', 'Accessories', 'Sportswear', 'Uniform & workwear']],
    ['grp-commit', 'Financial Commitments', ['Loan EMI', 'Credit card payment', 'Bank charges & fees', 'Insurance premium', 'Interest payment', 'Tax payment', 'Late fees & penalties']],
    ['grp-savings', 'Savings & Investments', ['Recurring deposit', 'Fixed deposit', 'Mutual fund SIP', 'Gold savings', 'Chit fund', 'Emergency fund top-up', 'Retirement savings', 'Shares']],
    ['grp-family', 'Family & Social', ['Family support', 'Celebrations', 'Social outings', 'Festivals', 'Remittance home', 'Friends & social', 'Weddings & events']],
    ['grp-housing', 'Housing', ['Rent', 'Maintenance charges', 'Property tax', 'Home insurance', 'Society charges', 'Moving & deposits']],
    ['grp-entertainment', 'Entertainment', ['Movies', 'Streaming subscriptions', 'Games', 'Sports & fitness', 'Hobbies', 'Events & concerts', 'Books & magazines']],
    ['grp-shopping', 'Shopping', ['General shopping', 'Electronics', 'Home decor', 'Online orders', 'Gadgets & accessories', 'Appliances']],
    ['grp-travel', 'Travel', ['Flights', 'Hotels & stays', 'Local transport on trip', 'Trip food', 'Travel insurance', 'Visa & documents', 'Trip activities']],
    ['grp-pets', 'Pets', ['Pet food', 'Vet visit', 'Pet grooming', 'Pet supplies', 'Pet medicines']],
    ['grp-gifts', 'Gifts & Donations', ['Gifts', 'Donations & charity', 'Religious offerings', 'Greeting cards & wrapping', 'Gift cards']],
    ['grp-misc', 'Miscellaneous', ['Other spending', 'Small cash payment', 'Tips & gratuities', 'Lost or broken items', 'Other']]
  ];
  var LEGACY_SUBS = { 'cat-groceries': 'grp-food', 'cat-eating': 'grp-outside', 'cat-bills': 'grp-utilities', 'cat-school': 'grp-kids', 'cat-medical': 'grp-health', 'cat-household': 'grp-household', 'cat-other': 'grp-misc' };
  var MAX_NAME = 40;

  function catNorm(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function catSlug(s) { return catNorm(s).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  function cats() { return Y.state.data.categories; }
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

  /* ---------- the tree: placing the taxonomy into a household, idempotently ---------- */
  // Adds whatever is missing and places legacy categories under their group. Never renames, moves a category that is
  // already placed, or removes anything. Running it twice changes nothing the second time.
  function ensureTree(d) {
    if (!d || !d.categories) return d;
    var list = d.categories;
    list.forEach(function (c) {
      if (c.archived === undefined) c.archived = false;
      if (c.parentId === undefined) c.parentId = null;
    });
    TREE.forEach(function (g) {
      var found = Y.find(list, g[0]) || list.filter(function (c) { return !c.parentId && c.kind === 'out' && catNorm(c.name) === catNorm(g[1]); })[0];
      if (!found) list.push({ id: g[0], name: g[1], kind: 'out', parentId: null, archived: false });
    });
    Object.keys(LEGACY_SUBS).forEach(function (id) {
      var c = Y.find(list, id);
      if (c && !c.parentId && c.kind === 'out' && Y.find(list, LEGACY_SUBS[id])) c.parentId = LEGACY_SUBS[id];
    });
    TREE.forEach(function (g) {
      g[2].forEach(function (name) {
        var exists = list.some(function (c) { return c.parentId === g[0] && catNorm(c.name) === catNorm(name); });
        if (exists) return;
        var id = 'sub-' + catSlug(g[1]) + '-' + catSlug(name), n = 2, base = id;
        while (Y.find(list, id)) { id = base + '-' + n; n += 1; }
        list.push({ id: id, name: name, kind: 'out', parentId: g[0], archived: false });
      });
    });
    return d;
  }
  var prevMigrate = Y.migrate;
  Y.migrate = function (d) { return ensureTree(prevMigrate(d)); };

  /* ---------- reading the tree ---------- */
  Y.categoryRoot = function (id) {
    var c = Y.find(cats(), id), guard = 0;
    while (c && c.parentId && guard < 5) { c = Y.find(cats(), c.parentId); guard += 1; }
    return c ? c.id : id;
  };
  Y.categoryFamily = function (id) {
    var out = [id];
    cats().forEach(function (c) { if (c.parentId === id) out.push(c.id); });
    return out;
  };
  // A category's path, for example "Food & Groceries › Groceries".
  Y.categoryPath = function (id) {
    var names = [], c = Y.find(cats(), id), guard = 0;
    while (c && guard < 5) { names.unshift(c.name); c = c.parentId ? Y.find(cats(), c.parentId) : null; guard += 1; }
    return names.length ? names.join(' › ') : Y.categoryName(id);
  };
  // True when the category, or any group it sits in, is one of ids. Spending on a subcategory counts for its group.
  Y.categoryCovers = function (childId, ids) {
    var c = Y.find(cats(), childId), guard = 0;
    while (c && guard < 5) {
      if (ids.indexOf(c.id) >= 0) return true;
      c = c.parentId ? Y.find(cats(), c.parentId) : null;
      guard += 1;
    }
    return false;
  };
  // Selectable in pickers: neither it nor any group above it is archived.
  Y.categorySelectable = function (c) {
    var guard = 0;
    while (c && guard < 5) {
      if (c.archived) return false;
      c = c.parentId ? Y.find(cats(), c.parentId) : null;
      guard += 1;
    }
    return true;
  };
  function roots(kind) { return cats().filter(function (c) { return !c.parentId && (!kind || c.kind === kind); }); }

  /* ---------- recently and frequently used: from posted entries only ---------- */
  Y.categoryRecent = function (kind, n) {
    var seen = [];
    var posted = Y.state.data.transactions.filter(Y.isPosted).slice().sort(function (a, b) {
      var ka = a.date + ' ' + (a.time || ''), kb = b.date + ' ' + (b.time || '');
      return ka < kb ? 1 : ka > kb ? -1 : 0;
    });
    posted.forEach(function (t) {
      if (seen.length >= n || !t.categoryId) return;
      var c = Y.find(cats(), t.categoryId);
      if (!c || c.kind !== kind || !Y.categorySelectable(c) || seen.indexOf(c.id) >= 0) return;
      seen.push(c.id);
    });
    return seen.map(function (id) { return Y.find(cats(), id); });
  };
  Y.categoryFrequent = function (kind, n) {
    var counts = {};
    Y.state.data.transactions.forEach(function (t) {
      if (!Y.isPosted(t) || !t.categoryId) return;
      var c = Y.find(cats(), t.categoryId);
      if (!c || c.kind !== kind || !Y.categorySelectable(c)) return;
      counts[c.id] = (counts[c.id] || 0) + 1;
    });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || (a < b ? -1 : 1); }).slice(0, n).map(function (id) { return Y.find(cats(), id); });
  };

  /* ---------- management: rules enforced in one place ---------- */
  Y.categoryNameError = function (name, parentId, exceptId) {
    var n = clean(name);
    if (!n) return 'Give the category a name.';
    if (n.length > MAX_NAME) return 'Keep the name to ' + MAX_NAME + ' characters or fewer.';
    var clash = cats().some(function (c) { return c.id !== exceptId && (c.parentId || null) === (parentId || null) && catNorm(c.name) === catNorm(n); });
    return clash ? 'A category with this name already exists here. Choose another name.' : null;
  };
  Y.addCategory = function (v) {
    if (!Y.can('manage_categories')) return { error: 'Your role can’t add categories.' };
    var parent = v.parentId ? Y.find(cats(), v.parentId) : null;
    if (v.parentId && (!parent || parent.parentId)) return { error: 'Choose a group to add the subcategory to.' };
    if (parent && parent.archived) return { error: 'That group is archived. Restore it first.' };
    var kind = parent ? parent.kind : v.kind;
    if (!parent && kind !== 'in' && kind !== 'out') return { error: 'Choose whether this is an expense or an income category.' };
    var err = Y.categoryNameError(v.name, parent ? parent.id : null);
    if (err) return { error: err };
    var c = { id: Y.uid('cat-'), name: clean(v.name), kind: kind, parentId: parent ? parent.id : null, archived: false, custom: true };
    Y.state.data.categories.push(c);
    Y.persist();
    return { ok: true, id: c.id };
  };
  Y.renameCategory = function (id, name) {
    if (!Y.can('manage_categories')) return { error: 'Your role can’t rename categories.' };
    var c = Y.find(cats(), id);
    if (!c) return { error: 'That category isn’t in this household.' };
    var err = Y.categoryNameError(name, c.parentId, id);
    if (err) return { error: err };
    c.name = clean(name);
    Y.persist();
    return { ok: true };
  };
  // Archive hides a category from new entries. Restore brings it back, but only once its group is active.
  Y.setCategoryArchived = function (id, archive) {
    if (!Y.can('manage_categories')) return { error: 'Your role can’t archive categories.' };
    var c = Y.find(cats(), id);
    if (!c) return { error: 'That category isn’t in this household.' };
    if (!archive && c.parentId) {
      var g = Y.find(cats(), c.parentId);
      if (g && g.archived) return { error: 'Restore its group first.' };
    }
    c.archived = !!archive;
    Y.persist();
    return { ok: true };
  };

  /* ---------- pickers ---------- */
  // <select> groups. Includes archived categories only when asked, or when one is already selected (so history reads correctly).
  Y.categoryOptgroups = function (kind, selectedId, includeArchived) {
    return roots(kind).map(function (g) {
      var kids = cats().filter(function (c) { return c.parentId === g.id; });
      var members = kids.length ? [g].concat(kids) : [g];
      var opts = members.filter(function (c) {
        return includeArchived || c.id === selectedId || Y.categorySelectable(c);
      }).map(function (c) {
        var label = c.id === g.id && kids.length ? g.name + ' (general)' : c.id === g.id ? g.name : c.name;
        return '<option value="' + E(c.id) + '"' + (c.id === selectedId ? ' selected' : '') + '>' + E(label) + (c.archived ? ' (archived)' : '') + '</option>';
      }).join('');
      return opts ? '<optgroup label="' + E(g.name) + '">' + opts + '</optgroup>' : '';
    }).join('');
  };
  function chipButtons(list) {
    return list.map(function (c) {
      return '<button type="button" class="chip-btn" data-cat-pick="' + E(c.id) + '">' + E(c.name) + '</button>';
    }).join('');
  }
  function browseHtml(kind) {
    return roots(kind).filter(Y.categorySelectable).map(function (g) {
      var kids = cats().filter(function (c) { return c.parentId === g.id && Y.categorySelectable(c); });
      return '<div class="cat-group"><p class="cat-group-name">' + E(g.name) + '</p><div class="cat-chips">' +
        '<button type="button" class="chip-btn" data-cat-pick="' + E(g.id) + '">' + E(kids.length ? g.name + ' (general)' : g.name) + '</button>' +
        chipButtons(kids) + '</div></div>';
    }).join('');
  }
  // The category field for entries: a search box, recent and frequent choices, then a full browse list.
  Y.categoryPickerHtml = function (kind, selectedId) {
    var recent = Y.categoryRecent(kind, 6), frequent = Y.categoryFrequent(kind, 6);
    var chosen = selectedId === undefined ? (recent[0] || frequent[0] || null) : Y.find(cats(), selectedId);
    var label = chosen ? Y.categoryPath(chosen.id) : '';
    var quick = '';
    if (recent.length) quick += '<div class="cat-quick"><p class="small muted">Recently used</p><div class="cat-chips">' + chipButtons(recent) + '</div></div>';
    if (frequent.length) quick += '<div class="cat-quick"><p class="small muted">Often used</p><div class="cat-chips">' + chipButtons(frequent) + '</div></div>';
    return '<div class="field cat-picker">' +
      '<input type="hidden" name="category" id="cat-value" value="' + E(chosen ? chosen.id : '') + '">' +
      '<label for="cat-search">Category</label>' +
      '<input class="input" id="cat-search" type="search" autocomplete="off" spellcheck="false" data-cat-search data-kind="' + E(kind) + '" aria-describedby="cat-hint" placeholder="Search, for example milk or haircut" value="' + E(label) + '">' +
      '<span class="hint" id="cat-hint">Search, or choose from the lists below.</span>' +
      quick +
      '<div class="cat-results" id="cat-results" aria-live="polite"></div>' +
      '<details class="cat-browse" id="cat-browse"><summary>Browse all categories</summary>' + browseHtml(kind) + '</details>' +
      '</div>';
  };
  Y.categorySearch = function (input) {
    if (input.hasAttribute('data-manage')) return manageFilter(input.value);
    var kind = input.getAttribute('data-kind') || 'out', q = catNorm(input.value);
    var box = document.getElementById('cat-results'), browse = document.getElementById('cat-browse');
    if (!box) return;
    if (!q) { box.innerHTML = ''; if (browse) browse.hidden = false; return; }
    var hits = cats().filter(function (c) {
      return c.kind === kind && Y.categorySelectable(c) && (catNorm(c.name).indexOf(q) >= 0 || catNorm(Y.categoryPath(c.id)).indexOf(q) >= 0);
    }).slice(0, 15);
    box.innerHTML = hits.length
      ? '<ul class="cat-hits">' + hits.map(function (c) { return '<li><button type="button" class="cat-hit" data-cat-pick="' + E(c.id) + '">' + E(Y.categoryPath(c.id)) + '</button></li>'; }).join('') + '</ul>'
      : '<p class="small muted">No category matches “' + E(input.value) + '”. Try a shorter word, or browse below.</p>';
    if (browse) browse.hidden = true;
  };
  Y.categoryPick = function (btn) {
    var c = Y.find(cats(), btn.getAttribute('data-cat-pick'));
    if (!c) return;
    var value = document.getElementById('cat-value'), search = document.getElementById('cat-search');
    var box = document.getElementById('cat-results'), browse = document.getElementById('cat-browse');
    if (value) value.value = c.id;
    if (search) search.value = Y.categoryPath(c.id);
    if (box) box.innerHTML = '';
    if (browse) { browse.open = false; browse.hidden = false; }
  };
  // Default for a new entry: the most recent choice of that kind, else the first group.
  Y.categoryDefault = function (kind) {
    var r = Y.categoryRecent(kind, 1)[0];
    return r ? r.id : (roots(kind)[0] ? roots(kind)[0].id : null);
  };

  /* ---------- the management screen ---------- */
  function manageFilter(text) {
    var q = catNorm(text);
    document.querySelectorAll('[data-cat-row]').forEach(function (row) {
      row.hidden = !!q && (row.getAttribute('data-search') || '').indexOf(q) < 0;
    });
  }
  function rowHtml(c, can) {
    var action = !can ? '' : c.archived
      ? '<button class="btn btn-secondary btn-small" type="button" data-action="cat-restore" data-id="' + E(c.id) + '">Restore</button>'
      : '<button class="btn btn-secondary btn-small" type="button" data-action="cat-archive" data-id="' + E(c.id) + '">Archive</button>';
    return '<li class="list-item static" data-cat-row data-search="' + E(catNorm(c.name)) + '"><div class="list-main"><div class="list-title">' + E(c.name) +
      (c.archived ? ' ' + Y.chip('Archived', 'neutral') : '') + '</div><div class="list-sub">' + (c.parentId ? 'Subcategory' : 'Group') + ' · ' + E(c.kind === 'in' ? 'Income' : 'Expense') + '</div></div>' + action + '</li>';
  }
  S.categories = function () {
    var can = Y.can('manage_categories'), top = cats().filter(function (c) { return !c.parentId; });
    var pickers = top.map(function (g) {
      var kids = cats().filter(function (c) { return c.parentId === g.id; });
      var opts = [g].concat(kids).filter(function (c) { return !c.archived || c.id === g.id; }).map(function (c) {
        return '<option value="' + E(c.id) + '">' + E(c.id === g.id ? g.name : c.name) + '</option>';
      }).join('');
      return '<optgroup label="' + E(g.name) + '">' + opts + '</optgroup>';
    }).join('');
    var groupsHtml = top.map(function (g) {
      var kids = cats().filter(function (c) { return c.parentId === g.id; });
      return '<section class="card mt14" aria-labelledby="g-' + E(g.id) + '"><div class="row-wrap jc-between"><h2 class="h-card-title" id="g-' + E(g.id) + '">' + E(g.name) + '</h2>' +
        (g.archived ? Y.chip('Archived', 'neutral') : '') + '</div><ul class="list">' + [g].concat(kids).map(function (c) { return rowHtml(c, can); }).join('') + '</ul></section>';
    }).join('');
    var addForm = can
      ? '<section class="card mt14" aria-labelledby="cat-add-title"><h2 class="h-card-title" id="cat-add-title">Add a category</h2>' +
        '<form id="form-cat-new" novalidate>' +
        '<div class="field"><label for="cat-new-name">Name</label><input class="input" id="cat-new-name" name="catname" type="text" maxlength="40" autocomplete="off" required></div>' +
        '<div class="field"><label for="cat-new-parent">Add under</label><select class="input" id="cat-new-parent" name="parent"><option value="">A new top-level category</option>' +
        top.filter(function (g) { return !g.archived; }).map(function (g) { return '<option value="' + E(g.id) + '">' + E(g.name) + '</option>'; }).join('') +
        '</select><span class="hint">Choose a group to add a subcategory. Otherwise the new category is top level.</span></div>' +
        '<fieldset class="field fieldset"><legend>Type, for top-level categories</legend><label class="radio"><input type="radio" name="kind" value="out" checked> Expense</label><label class="radio"><input type="radio" name="kind" value="in"> Income</label></fieldset>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-primary btn-small" type="submit">Add category</button></form></section>' +
        '<section class="card mt14" aria-labelledby="cat-rn-title"><h2 class="h-card-title" id="cat-rn-title">Rename a category</h2>' +
        '<form id="form-cat-rename" novalidate>' +
        '<div class="field"><label for="cat-rn-pick">Category</label><select class="input" id="cat-rn-pick" name="cat">' + pickers + '</select></div>' +
        '<div class="field"><label for="cat-rn-name">New name</label><input class="input" id="cat-rn-name" name="catname" type="text" maxlength="40" autocomplete="off" required></div>' +
        '<p class="small muted">Entries show the new name. Their amounts, dates and history do not change.</p>' +
        '<div id="form-message" aria-live="polite"></div><button class="btn btn-secondary btn-small" type="submit">Save name</button></form></section>'
      : '<p class="small muted mt14">Only members with the category permission can add, rename or archive categories. Everyone can see the full list.</p>';
    return '<div class="screen-head"><p class="eyebrow"><a href="#/money">Money</a> / Categories</p><h1 class="display">Categories</h1>' +
      '<p>Groups hold subcategories. Archive a category to hide it from new entries. Past entries keep it, and it stays readable in history.</p></div>' +
      '<div class="field"><label for="cat-manage-search">Search categories</label><input class="input" id="cat-manage-search" type="search" data-cat-search data-manage="1" autocomplete="off" spellcheck="false" placeholder="For example: tea or fuel"></div>' +
      groupsHtml + addForm;
  };

  /* ---------- form and action handlers (wired from app.js) ---------- */
  Y.submitCategoryNew = function (form, message, setError) {
    var parent = form.querySelector('#cat-new-parent').value;
    var kind = form.querySelector('input[name="kind"]:checked');
    var res = Y.addCategory({ name: form.querySelector('#cat-new-name').value, parentId: parent || null, kind: kind ? kind.value : 'out' });
    if (res.error) { setError(form, 'cat-new-name', res.error); return message(form, 'error', res.error); }
    Y.flash('Category added.');
    return Y.go('#/categories');
  };
  Y.submitCategoryRename = function (form, message, setError) {
    var res = Y.renameCategory(form.querySelector('#cat-rn-pick').value, form.querySelector('#cat-rn-name').value);
    if (res.error) { setError(form, 'cat-rn-name', res.error); return message(form, 'error', res.error); }
    Y.flash('Category renamed. Entries show the new name.');
    return Y.go('#/categories');
  };
  Y.categoryArchiveAction = function (id, archive) {
    var res = Y.setCategoryArchived(id, archive);
    Y.flash(res.error ? res.error : archive ? 'Category archived. Past entries keep it.' : 'Category restored.');
    return Y.go('#/categories');
  };
})();
