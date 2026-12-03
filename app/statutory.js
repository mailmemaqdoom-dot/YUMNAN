/* YUMNAN statutory rules: the one place where payroll rates, wage ceilings and thresholds are written down.
   Every rule has an effective date. The rule used for a payroll month is the latest one that started on or before the
   first day of that month. Amounts are in minor units of the rule's currency (paise for INR).
   Only rulesets listed here are calculated. Any other country is treated as manual: nothing is invented.
   Verify against the current official notifications before relying on an estimate. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  Y.STATUTORY = {
    // India: Employees' Provident Fund and Miscellaneous Provisions Act, 1952 (EPF scheme and EPS scheme).
    IN: [
      {
        from: '2014-09-01',
        currency: 'INR',
        employeeRate: 0.12,          // employee's EPF contribution, on the EPF wage
        employerEpfRate: 0.12,       // total employer share before the EPS split
        epsRate: 0.0833,             // pension (EPS) part of the employer share
        epsWageCeiling: 1500000,     // ₹15,000 a month
        epfWageCeiling: 1500000,     // ₹15,000 a month, unless the higher-wage arrangement applies
        edliRate: 0.005,             // EDLI contribution, employer only
        edliWageCeiling: 1500000,
        adminRate: 0.005,            // administration charge, employer, per establishment (off unless enabled)
        adminMinimumMonthly: 50000,  // ₹500 a month per establishment
        rounding: 'nearest rupee',
        note: 'Wage ceiling ₹15,000 a month and the 8.33% pension split apply from 1 Sep 2014.'
      }
    ]
  };

  // The payroll months a rule covers start on or after its `from` date.
  Y.statutoryFor = function (country, monthISO, list) {
    var rules = list || Y.STATUTORY[country];
    if (!rules || !rules.length) return null;
    var day = (monthISO || Y.isoToday().slice(0, 7)) + '-01', best = null;
    rules.forEach(function (r) {
      if (r.from <= day && (!best || r.from > best.from)) best = r;
    });
    return best;
  };
  // Countries with a verified payroll ruleset. Others are entered by hand.
  Y.PAYROLL_COUNTRIES = [
    { code: 'IN', name: 'India', calculated: true },
    { code: 'KE', name: 'Kenya', calculated: false },
    { code: 'AE', name: 'United Arab Emirates', calculated: false },
    { code: 'GB', name: 'United Kingdom', calculated: false },
    { code: 'US', name: 'United States', calculated: false },
    { code: 'OTHER', name: 'Another country', calculated: false }
  ];
  Y.payrollCountry = function (code) {
    return Y.PAYROLL_COUNTRIES.filter(function (c) { return c.code === code; })[0] || null;
  };
})();
