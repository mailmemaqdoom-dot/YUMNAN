/* YUMNAN country and currency reference (Phase 10). One source for every country and territory selector.
   Countries: ISO 3166-1 alpha-2 codes. Region: continent group (A Africa, M Americas, N Antarctica, S Asia, E Europe, O Oceania).
   Default currency: a SUGGESTION only. A household's Master Currency is always chosen separately.
   Currencies: ISO 4217 codes come from the platform list (Intl), with decimal places taken from the currency itself. */
(function () {
  'use strict';
  var Y = window.YUMNAN;

  var REGIONS = { A: 'Africa', M: 'Americas', N: 'Antarctica', S: 'Asia', E: 'Europe', O: 'Oceania' };
  // code region currency
  var DATA = 'AD E EUR AE S AED AF S AFN AG M XCD AI M XCD AL E ALL AM S AMD AO A AOA AQ N USD AR M ARS AS O USD AT E EUR AU O AUD AW M AWG AX E EUR AZ S AZN ' +
    'BA E BAM BB M BBD BD S BDT BE E EUR BF A XOF BG E BGN BH S BHD BI A BIF BJ A XOF BL M EUR BM M BMD BN S BND BO M BOB BQ M USD BR M BRL BS M BSD BT S BTN BV N NOK BW A BWP BY E BYN BZ M BZD ' +
    'CA M CAD CC O AUD CD A CDF CF A XAF CG A XAF CH E CHF CI A XOF CK O NZD CL M CLP CM A XAF CN S CNY CO M COP CR M CRC CU M CUP CV A CVE CW M ANG CX O AUD CY E EUR CZ E CZK ' +
    'DE E EUR DJ A DJF DK E DKK DM M XCD DO M DOP DZ A DZD EC M USD EE E EUR EG A EGP EH A MAD ER A ERN ES E EUR ET A ETB FI E EUR FJ O FJD FK M FKP FM O USD FO E DKK FR E EUR ' +
    'GA A XAF GB E GBP GD M XCD GE S GEL GF M EUR GG E GBP GH A GHS GI E GIP GL M DKK GM A GMD GN A GNF GP M EUR GQ A XAF GR E EUR GS N GBP GT M GTQ GU O USD GW A XOF GY M GYD ' +
    'HK S HKD HM N AUD HN M HNL HR E EUR HT M HTG HU E HUF ID S IDR IE E EUR IL S ILS IM E GBP IN S INR IO A USD IQ S IQD IR S IRR IS E ISK IT E EUR ' +
    'JE E GBP JM M JMD JO S JOD JP S JPY KE A KES KG S KGS KH S KHR KI O AUD KM A KMF KN M XCD KP S KPW KR S KRW KW S KWD KY M KYD KZ S KZT LA S LAK LB S LBP LC M XCD LI E CHF LK S LKR LR A LRD LS A LSL LT E EUR LU E EUR LV E EUR LY A LYD ' +
    'MA A MAD MC E EUR MD E MDL ME E EUR MF M EUR MG A MGA MH O USD MK E MKD ML A XOF MM S MMK MN S MNT MO S MOP MP O USD MQ M EUR MR A MRU MS M XCD MT E EUR MU A MUR MV S MVR MW A MWK MX M MXN MY S MYR MZ A MZN ' +
    'NA A NAD NC O XPF NE A XOF NF O AUD NG A NGN NI M NIO NL E EUR NO E NOK NP S NPR NR O AUD NU O NZD NZ O NZD OM S OMR PA M PAB PE M PEN PF O XPF PG O PGK PH S PHP PK S PKR PL E PLN PM M EUR PN O NZD PR M USD PS S ILS PT E EUR PW O USD PY M PYG ' +
    'QA S QAR RE A EUR RO E RON RS E RSD RU E RUB RW A RWF SA S SAR SB O SBD SC A SCR SD A SDG SE E SEK SG S SGD SH A SHP SI E EUR SJ E NOK SK E EUR SL A SLE SM E EUR SN A XOF SO A SOS SR M SRD SS A SSP ST A STN SV M SVC SX M ANG SY S SYP SZ A SZL ' +
    'TC M USD TD A XAF TF N EUR TG A XOF TH S THB TJ S TJS TK O NZD TL S USD TM S TMT TN A TND TO O TOP TR S TRY TT M TTD TV O AUD TW S TWD TZ A TZS UA E UAH UG A UGX UM O USD US M USD UY M UYU UZ S UZS ' +
    'VA E EUR VC M XCD VE M VES VG M USD VI M USD VN S VND VU O VUV WF O XPF WS O WST YE S YER YT A EUR ZA A ZAR ZM A ZMW ZW A ZWG';

  var tokens = DATA.split(' ');
  Y.COUNTRIES = [];
  for (var i = 0; i + 2 < tokens.length; i += 3) {
    Y.COUNTRIES.push({ code: tokens[i], region: REGIONS[tokens[i + 1]], currency: tokens[i + 2] });
  }
  Y.REGION_NAMES = REGIONS;

  var byCode = {};
  Y.COUNTRIES.forEach(function (c) { byCode[c.code] = c; });
  Y.countryInfo = function (code) { return byCode[code] || null; };
  Y.isCountryCode = function (code) { return !!byCode[code]; };

  // Country names come from the platform’s own display names, so spelling follows the browser’s data.
  var regionNames = null;
  try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { regionNames = null; }
  function nameOf(code) {
    try { return (regionNames && regionNames.of(code)) || code; } catch (e) { return code; }
  }
  Y.countryName = nameOf;
  Y.flagOf = function (code) {
    if (!/^[A-Z]{2}$/.test(code || '')) return '';
    return String.fromCodePoint.apply(null, code.split('').map(function (c) { return 0x1F1E6 + c.charCodeAt(0) - 65; }));
  };

  // Suggested default currency for each country (the Master Currency stays a separate choice).
  Y.DEFAULT_CUR = {};
  Y.COUNTRIES.forEach(function (c) { Y.DEFAULT_CUR[c.code] = c.currency; });

  Y.countriesFor = function (currency) {
    return Y.COUNTRIES.filter(function (c) { return c.currency === currency; })
      .map(function (c) { return { code: c.code, name: nameOf(c.code), flag: Y.flagOf(c.code), region: c.region }; });
  };

  // Searchable country list: name, code and region all match.
  Y.countryList = Y.COUNTRIES.map(function (c) {
    var n = nameOf(c.code);
    return { value: c.code, label: Y.flagOf(c.code) + ' ' + n, search: (n + ' ' + c.code + ' ' + c.region).toLowerCase(), region: c.region };
  }).sort(function (a, b) { return a.label.localeCompare(b.label, 'en'); });

  function currencyNameOf(code) {
    try { return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code); } catch (e) { return code; }
  }
  var currencyNames = null;
  try { currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' }); } catch (e) { currencyNames = null; }
  Y.currencyName = function (code) { try { return (currencyNames && currencyNames.of(code)) || code; } catch (e) { return code; } };

  function allCurrencyCodes() {
    if (typeof Intl.supportedValuesOf === 'function') return Intl.supportedValuesOf('currency');
    return ['USD', 'EUR', 'GBP', 'INR', 'KES'];
  }
  Y.CURRENCY_CODES = allCurrencyCodes();
  Y.currencyList = Y.CURRENCY_CODES.map(function (c) {
    var where = Y.countriesFor(c);
    var name = Y.currencyName(c), sym = Y.symbolOf(c);
    var flag = where.length ? where[0].flag : '';
    return {
      value: c,
      label: (flag ? flag + ' ' : '') + c + ' · ' + name + ' (' + sym + ')',
      sub: where.map(function (x) { return x.name; }).join(', '),
      search: (c + ' ' + name + ' ' + sym + ' ' + where.map(function (x) { return x.name; }).join(' ')).toLowerCase()
    };
  });
  Y.comboLabel = function (kind, value) {
    if (!value) return '';
    if (kind === 'country') { var c = Y.countryList.filter(function (x) { return x.value === value; })[0]; return c ? c.label : ''; }
    var k = Y.currencyList.filter(function (x) { return x.value === value; })[0];
    return k ? k.label : value;
  };
  Y.currencyDecimals = function (code) { return Y.digitsOf(code); };
})();
