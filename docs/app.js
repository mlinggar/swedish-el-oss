/* Swedish EL: charts + interaction. Reads window.__DATA__ (see build_site.py).
   Concept "the honest line": solid ink = recorded, accent + soft band = forecast. */
(function () {
  "use strict";
  var D = window.__DATA__;
  var $ = function (s) { return document.querySelector(s); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!D) { document.getElementById("now-spot").textContent = "n/a"; return; }

  // ---- palette (must match styles.css) ----
  var C = {
    ink: "#23211e", muted: "#23211e", line: "#e6ddd2",
    accent: "#da6d58", band: "rgba(218,105,88,0.16)",
    spot: "#c67758", tax: "#b59a72", grid: "#a08b6e", vat: "#6b5d4c",
    cheap: "#4e6851", mid: "#d4b483", dear: "#b83a2d"
  };

  var PRICE_TIERS = ["#4e6851", "#918e6a", "#d4b483", "#c67758", "#b83a2d"];
  function tierIdx(t) { t = Math.max(0, Math.min(1, t)); return Math.min(4, Math.floor(t * 5)); }
  function priceColor(t) { return PRICE_TIERS[tierIdx(t)]; }
  function tierOf(v, lo, hi) { return priceColor(hi > lo ? (v - lo) / (hi - lo) : 0.5); }

  function fmt(v, n) { n = n == null ? 2 : n; return v == null ? "·" : Number(v).toLocaleString("en-SE", { minimumFractionDigits: n, maximumFractionDigits: n }); }

  var zone = "SE4";
  var dvKey = "wind_now";
  var planView = "dow";
  var charts = {};

  function el(id) {
    if (charts[id]) return charts[id];
    var dom = document.getElementById(id);
    if (!dom || !window.echarts) return null;
    charts[id] = echarts.init(dom, null, { renderer: "canvas" });
    return charts[id];
  }

  // ---- the honest line (actual + forecast band). cfg: {windowDays, filter, measure}. ----
  function lineOption(z, cfg) {
    cfg = cfg || {};
    var s = D.chart.series[z] || {}, dates = D.chart.dates || [], n = dates.length;
    var bill = cfg.measure === "bill";
    var actual = (bill ? s.actual_bill : s.actual_spot) || [];
    var fc = (bill ? s.fc_bill : s.fc_spot) || [];
    var p10 = (bill ? s.fc_bill_p10 : s.fc_spot_p10) || [];
    var p90 = (bill ? s.fc_bill_p90 : s.fc_spot_p90) || [];

    var idx = [];
    for (var i = 0; i < n; i++) idx.push(i);
    if (cfg.windowDays && n > cfg.windowDays) idx = idx.slice(n - cfg.windowDays);
    if (cfg.filter) {
      var fl = cfg.filter;
      idx = idx.filter(function (i) {
        var d = dates[i], y = +d.slice(0, 4), mo = +d.slice(5, 7), q = Math.ceil(mo / 3);
        if (fl.year === "2025" && y !== 2025) return false;
        if (fl.year === "2026" && y !== 2026) return false;
        if (fl.year === "all" && y < 2025) return false;
        if (fl.quarter !== "all" && q !== +fl.quarter) return false;
        if (fl.month !== "all" && mo !== +fl.month) return false;
        return true;
      });
    }
    var xd = [], fa = [], ff = [], f10 = [], f90 = [];
    for (var j = 0; j < idx.length; j++) {
      var k = idx[j];
      xd.push(dates[k]); fa.push(actual[k]); ff.push(fc[k]); f10.push(p10[k]); f90.push(p90[k]);
    }
    // bridge the present so the line runs continuously into the forecast
    var lastA = -1;
    for (var m = 0; m < fa.length; m++) if (fa[m] != null) lastA = m;
    if (lastA >= 0 && ff[lastA] == null) { ff[lastA] = fa[lastA]; f10[lastA] = fa[lastA]; f90[lastA] = fa[lastA]; }
    var band = f10.map(function (v, i) { return (v == null || f90[i] == null) ? null : f90[i] - v; });

    return {
      animation: !reduce, animationDuration: 900, animationEasing: "cubicOut",
      grid: { left: 6, right: 10, top: 14, bottom: 4, containLabel: true },
      tooltip: {
        trigger: "axis", backgroundColor: "#ffffff", borderColor: C.line, borderWidth: 1,
        textStyle: { color: C.ink, fontSize: 12 }, padding: [8, 12],
        valueFormatter: function (v) { return v == null ? "·" : fmt(v, 3) + " SEK/kWh"; }
      },
      xAxis: { type: "category", data: xd, boundaryGap: false, axisLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 }, axisTick: { show: false } },
      yAxis: { type: "value", scale: true, splitLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 } },
      series: [
        { name: "p10", type: "line", stack: "band", data: f10, lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 }, symbol: "none", silent: true },
        { name: "range", type: "line", stack: "band", data: band, lineStyle: { opacity: 0 }, areaStyle: { color: C.band }, symbol: "none", silent: true },
        { name: "Recorded", type: "line", data: fa, showSymbol: false, lineStyle: { color: C.ink, width: 2.2 }, emphasis: { disabled: true }, connectNulls: false },
        { name: "Forecast", type: "line", data: ff, showSymbol: false, lineStyle: { color: C.accent, width: 2.2, type: "dashed" }, connectNulls: true }
      ]
    };
  }

  // ---- trend chart filter (year / quarter / month / measure); defaults to the recent month ----
  var trendFilter = (function () {
    var latest = (D.meta && D.meta.latest_date) || "";
    var y = +latest.slice(0, 4), m = +latest.slice(5, 7);
    if (!y || !m) { var now = new Date(); y = now.getFullYear(); m = now.getMonth() + 1; }
    return { year: String(y), quarter: String(Math.ceil(m / 3)), month: String(m), measure: "spot" };
  })();

  function renderHero() {
    var c = el("hero-chart"); if (c) c.setOption(lineOption(zone, { windowDays: 120 }), true);
  }

  function renderTrend() {
    var c = el("trend-chart");
    if (c) c.setOption(lineOption(zone, { filter: trendFilter, measure: trendFilter.measure }), true);
    $("#trend-title").textContent = (trendFilter.measure === "bill" ? "Bill price" : "Spot price") + " and forecast · " + zone;
  }

  function initSlicer() {
    document.querySelectorAll("#trend-slicer .seg").forEach(function (seg) {
      var key = seg.getAttribute("data-filter");
      seg.querySelectorAll("button").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === trendFilter[key]));
        b.addEventListener("click", function () {
          seg.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
          trendFilter[key] = b.getAttribute("data-v");
          renderTrend();
        });
      });
    });
    var sm = $("#slicer-month");
    if (sm) {
      sm.value = trendFilter.month;
      sm.addEventListener("change", function () { trendFilter.month = sm.value; renderTrend(); });
    }
  }

  function scaleOf(vals) {
    var ok = vals.filter(function (v) { return v != null && isFinite(v); });
    return ok.length ? [Math.min.apply(null, ok), Math.max.apply(null, ok)] : [0, 1];
  }
  function spotScale() {
    var w = D.now[zone] || {}, h = D.horizon[zone] || {}, p = D.plan[zone] || {};
    return scaleOf([w.spot, (h.day || {}).spot, (h.week || {}).spot, (h.month || {}).spot, p.offpeak, p.peak]);
  }
  function billScale() {
    var w = D.now[zone] || {}, h = D.horizon[zone] || {};
    return scaleOf([w.bill, (h.day || {}).bill, (h.week || {}).bill, (h.month || {}).bill]);
  }

  // ---- hero now numbers ----
  function countUp(node, to, n) {
    if (to == null) { node.textContent = "·"; return; }
    if (reduce) { node.textContent = fmt(to, n); return; }
    var from = 0, t0 = performance.now(), dur = 750;
    (function step(t) {
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      node.textContent = fmt(from + (to - from) * e, n);
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }
  function renderNow() {
    var w = D.now[zone] || {}, s = spotScale(), b = billScale();
    $("#now-zone").textContent = zone;
    $("#hero-zone-label").textContent = zone + " · SEK/kWh";
    countUp($("#now-spot"), w.spot, 2);
    countUp($("#now-bill"), w.bill, 2);
    $("#now-spot").style.color = w.spot == null ? "" : tierOf(w.spot, s[0], s[1]);
    $("#now-bill").style.color = w.bill == null ? "" : tierOf(w.bill, b[0], b[1]);
    $("#now-date").textContent = w.date || "·";
  }

  // ---- horizon cards ----
  function renderHorizon() {
    var h = D.horizon[zone] || {}, order = [["day", "Next day"], ["week", "Next week"], ["month", "Next month"]];
    var s = spotScale(), b = billScale();
    $("#horizon-grid").innerHTML = order.map(function (o) {
      var d = h[o[0]] || {};
      return '<article class="hcard" data-reveal>' +
        '<p class="h-when">' + o[1] + (d.start ? " · " + d.start : "") + '</p>' +
        '<div class="h-row"><span class="h-k">Spot price</span><span><span class="h-v tnum" style="color:' + (d.spot == null ? "inherit" : tierOf(d.spot, s[0], s[1])) + '">' + fmt(d.spot) + '</span>' +
          '<div class="h-range">range ' + fmt(d.spot_p10) + ' - ' + fmt(d.spot_p90) + '</div></span></div>' +
        '<div class="h-row"><span class="h-k">All-in bill</span><span><span class="h-v tnum" style="color:' + (d.bill == null ? "inherit" : tierOf(d.bill, b[0], b[1])) + '">' + fmt(d.bill) + '</span>' +
          '<div class="h-range">range ' + fmt(d.bill_p10) + ' - ' + fmt(d.bill_p90) + '</div></span></div>' +
        '</article>';
    }).join("");
  }

  // ---- bill breakdown ----
  function renderBill() {
    var b = D.bill[zone] || {};
    var comps = [["spot", "Spot price", "The market part. Moves every day."],
                 ["tax", "Energy tax", "Fixed state tax on electricity."],
                 ["grid_fee", "Grid fee", "Paying for the network to your home."],
                 ["vat", "VAT", "25% on top of everything."]];
    var vals = comps.map(function (c) { return b[c[0]] || 0; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var cols = comps.map(function (c) { return tierOf(b[c[0]] || 0, lo, hi); });
    cols[3] = "#c67758";
    $("#bill-list").innerHTML = comps.map(function (c, i) {
      return '<li><span class="sw" style="background:' + cols[i] + '"></span>' +
        '<span class="nm">' + c[1] + '<span class="desc">' + c[2] + '</span></span>' +
        '<span class="vv tnum" style="color:' + cols[i] + '">' + fmt(b[c[0]]) + '</span></li>';
    }).join("");
    $("#bill-total").textContent = fmt(b.total) + " SEK/kWh";

    var chart = el("bill-chart");
    if (chart) chart.setOption({
      animation: !reduce, grid: { left: 6, right: 10, top: 8, bottom: 4, containLabel: true },
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: function (v) { return fmt(v, 3); } },
      xAxis: { type: "value", splitLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 } },
      yAxis: { type: "category", data: [zone], axisLabel: { color: C.ink, fontSize: 13, fontWeight: 600 }, axisLine: { show: false }, axisTick: { show: false } },
      series: comps.map(function (c, i) {
        return { name: c[1], type: "bar", stack: "bill", barWidth: 46, itemStyle: { color: cols[i] }, data: [b[c[0]] || 0] };
      })
    }, true);
  }

  // ---- plan your use ----
  function renderPlan() {
    var p = D.plan[zone] || {}, s = spotScale();
    $("#plan-hour").textContent = p.cheapest_hour != null ? ("0" + p.cheapest_hour).slice(-2) : "·";
    $("#plan-offpeak").textContent = fmt(p.offpeak);
    $("#plan-peak").textContent = fmt(p.peak);
    $("#plan-offpeak").style.color = p.offpeak == null ? "" : tierOf(p.offpeak, s[0], s[1]);
    $("#plan-peak").style.color = p.peak == null ? "" : tierOf(p.peak, s[0], s[1]);
    var dow = p.day_of_week || [], names = p.dow_names || [];
    var minI = -1, minV = Infinity;
    dow.forEach(function (v, i) { if (v != null && v < minV) { minV = v; minI = i; } });
    $("#plan-cheapday").textContent = minI >= 0 ? names[minI] : "·";

    var isHour = planView === "hour";
    var vals = isHour ? (p.hourly || []) : dow;
    var labels = isHour ? vals.map(function (v, h) { return ("0" + h).slice(-2) + ":00"; }) : names;
    $("#plan-chart-title").textContent = isHour ? "Average price by hour of day" : "Average price by day of week";

    var finite = vals.filter(function (v) { return v != null; });
    var lo = Math.min.apply(null, finite), hi = Math.max.apply(null, finite);
    var chart = el("dow-chart");
    if (chart) chart.setOption({
      animation: !reduce, grid: { left: 6, right: 10, top: 12, bottom: 4, containLabel: true },
      tooltip: { valueFormatter: function (v) { return fmt(v, 3) + " SEK/kWh"; } },
      xAxis: { type: "category", data: labels, axisLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 }, axisTick: { show: false } },
      yAxis: { type: "value", scale: true, splitLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 } },
      series: [{
        name: "Avg spot", type: "bar", barWidth: isHour ? "52%" : "56%",
        data: vals.map(function (v) {
          var t = (hi > lo && v != null) ? (v - lo) / (hi - lo) : 0;
          return { value: v, itemStyle: { color: priceColor(t), borderRadius: [6, 6, 0, 0] } };
        })
      }]
    }, true);
  }

  // ---- zone comparison bars (HTML) ----
  function renderZones() {
    var zones = D.meta.zones;
    var vals = zones.map(function (z) { return (D.now[z] || {}).spot; });
    var ok = vals.filter(function (v) { return v != null; });
    var lo = ok.length ? Math.min.apply(null, ok) : 0, hi = ok.length ? Math.max.apply(null, ok) : 1;
    $("#zone-bars").innerHTML = zones.map(function (z, i) {
      var v = vals[i], t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
      return '<div class="zone-row"><span class="z">' + z + '</span>' +
        '<div class="track"><div class="fill" data-w="' + Math.round(18 + (v / hi) * 82) + '" style="background:' + priceColor(t) + '"></div></div>' +
        '<span class="val tnum" style="color:' + priceColor(t) + '">' + fmt(v) + '</span></div>';
    }).join("");
    requestAnimationFrame(function () {
      document.querySelectorAll(".zone-row .fill").forEach(function (f) {
        f.style.transform = "scaleX(" + parseFloat(f.getAttribute("data-w")) / 100 + ")";
      });
    });
    paintZones(vals, lo, hi);
  }

  function paintZones(vals, lo, hi) {
    (D.meta.zones || []).forEach(function (z, i) {
      var t = (hi > lo && vals[i] != null) ? (vals[i] - lo) / (hi - lo) : 0.5;
      var col = priceColor(t), fg = (tierIdx(t) === 0 || tierIdx(t) === 4) ? "#dcc9a9" : "#23211e";
      document.querySelectorAll(".se-map .z" + (i + 1)).forEach(function (e) { e.style.fill = col; });
      var lab = document.querySelectorAll(".se-labels text")[i];
      if (lab) lab.style.fill = fg;
      var badge = document.querySelector(".zone-badge.z" + (i + 1));
      if (badge) { badge.style.background = col; badge.style.color = fg; }
    });
  }

  // ---- drivers: situation + correlation to the spot price ----
  function renderDrivers() {
    var dr = D.drivers; if (!dr) return;
    var groups = [
      { label: "Weather", items: ["temp_now", "wind_now", "precip_now"] },
      { label: "Hydro", items: ["discharge_now"] },
      { label: "Gas", items: ["gas_asof"] }
    ];
    $("#driver-cards").innerHTML = groups.map(function (g) {
      var rows = g.items.map(function (fk) {
        var meta = dr.meta[fk] || {}, latest = (dr.latest[zone] || {})[fk] || {}, r = (dr.correlation[zone] || {})[fk];
        var rTxt = (r == null ? "·" : "r " + (r >= 0 ? "+" : "") + fmt(r, 2));
        return '<li><span class="dc-nm">' + meta.label + '</span>' +
          '<span class="dc-v tnum">' + fmt(latest.v, 1) + ' <small>' + meta.unit + '</small></span>' +
          '<span class="dc-r ' + (r >= 0 ? "pos" : "neg") + '">' + rTxt + '</span></li>';
      }).join("");
      return '<article class="dcard" data-reveal><p class="dc-h">' + g.label + '</p><ul class="dc-list">' + rows + '</ul></article>';
    }).join("");
  }

  function renderCorr() {
    var c = el("corr-chart"); if (!c || !D.drivers) return;
    var dr = D.drivers;
    var corr = (dr.correlation || {})[zone] || {};
    var items = Object.keys(dr.meta).map(function (fk) {
      return { label: dr.meta[fk].label, r: corr[fk] || 0 };
    }).sort(function (a, b) { return a.r - b.r; });
    c.setOption({
      animation: !reduce,
      grid: { left: 6, right: 18, top: 8, bottom: 4, containLabel: true },
      tooltip: { valueFormatter: function (v) { return "r = " + fmt(v, 2); } },
      xAxis: { type: "value", min: -1, max: 1, splitLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 } },
      yAxis: { type: "category", data: items.map(function (i) { return i.label; }), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: C.ink, fontSize: 12 } },
      series: [{
        type: "bar", barWidth: 15,
        data: items.map(function (i) {
          return { value: i.r, itemStyle: { color: i.r >= 0 ? C.dear : C.cheap, borderRadius: 3 } };
        })
      }]
    }, true);
  }

  function renderCorrNote() {
    var dr = D.drivers, note = $("#corr-take");
    if (!dr || !note) return;
    var corr = (dr.correlation || {})[zone] || {};
    var pos = null, neg = null;
    Object.keys(dr.meta).forEach(function (fk) {
      var r = corr[fk]; if (r == null) return;
      var lab = (dr.meta[fk].label || "").toLowerCase();
      if (r > 0 && (!pos || r > pos.r)) pos = { label: lab, r: r };
      if (r < 0 && (!neg || r < neg.r)) neg = { label: lab, r: r };
    });
    var s = "";
    if (pos && neg) s = "In " + zone + ", " + pos.label + " pushes electricity prices up the most, while " + neg.label + " pulls them down.";
    else if (pos) s = "In " + zone + ", " + pos.label + " pushes electricity prices up the most.";
    else if (neg) s = "In " + zone + ", " + neg.label + " pulls electricity prices down.";
    note.textContent = s;
  }

  function renderDriverChart() {
    var c = el("dv-chart"); if (!c || !D.drivers) return;
    var t = (D.drivers.trend || {})[zone] || {};
    var meta = D.drivers.meta[dvKey] || {};
    $("#dv-label").textContent = (meta.label || "").toLowerCase();
    c.setOption({
      animation: !reduce,
      grid: { left: 6, right: 6, top: 22, bottom: 4, containLabel: true },
      tooltip: { trigger: "axis" },
      legend: { data: ["Spot price", meta.label || ""], textStyle: { color: C.muted, fontSize: 11 } },
      xAxis: { type: "category", data: t.dates || [], boundaryGap: false, axisLabel: { color: C.muted, fontSize: 11 }, axisLine: { lineStyle: { color: C.line } }, axisTick: { show: false } },
      yAxis: [
        { type: "value", scale: true, splitLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 } },
        { type: "value", scale: true, splitLine: { show: false }, axisLabel: { color: C.muted, fontSize: 11 } }
      ],
      series: [
        { name: "Spot price", type: "line", data: t.spot || [], showSymbol: false, lineStyle: { color: C.accent, width: 2 }, yAxisIndex: 0 },
        { name: meta.label || "", type: "line", data: t[dvKey] || [], showSymbol: false, lineStyle: { color: C.ink, width: 1.8 }, yAxisIndex: 1 }
      ]
    }, true);
  }

  function renderDvSeg() {
    if (!D.drivers) return;
    $("#dv-seg").innerHTML = Object.keys(D.drivers.meta).map(function (fk) {
      return '<button type="button" data-dv="' + fk + '" aria-pressed="' + (fk === dvKey) + '">' + D.drivers.meta[fk].label + '</button>';
    }).join("");
    $("#dv-seg").querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        dvKey = b.getAttribute("data-dv");
        $("#dv-seg").querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        renderDriverChart();
      });
    });
  }

  // ---- warm your home for less (heating load-shifting) ----
  var HEAT = { ua: 1.0, cop: 3.0 };   // assumed home heat-loss + heat-pump COP

  function heatWindow(bills) {
    var W = Math.min(6, bills.length);
    if (!W) return { from: 0, to: 0 };
    var best = { sum: Infinity, from: 0, to: W - 1 };
    for (var s = 0; s + W <= bills.length; s++) {
      var sum = 0;
      for (var k = 0; k < W; k++) { var v = bills[s + k]; sum += (v == null ? Infinity : v); }
      if (sum < best.sum) best = { sum: sum, from: s, to: s + W - 1 };
    }
    return best;
  }

  function renderWarmCost() {
    var set = parseFloat($("#warm-setpoint").value), t = parseFloat($("#warm-outtemp").value);
    var price = ((D.warm[zone] || {}).today || {}).bill || (D.now[zone] || {}).bill;
    $("#warm-setpoint-val").textContent = fmt(set, 1) + " °C";
    $("#warm-outtemp-val").textContent = fmt(t, 1) + " °C";
    var kwh = HEAT.ua * Math.max(0, set - t) / HEAT.cop;
    var daily = kwh * price, saveDay = HEAT.ua / HEAT.cop * price;
    $("#warm-cost").textContent = fmt(daily, 0);
    $("#warm-cost-month").textContent = fmt(daily * 30.4, 0);
    $("#warm-kwh").textContent = fmt(kwh, 1);
    $("#warm-price").textContent = fmt(price, 2);
    $("#warm-save").textContent = "Each degree lower on the setpoint saves about " + fmt(saveDay, 1) + " SEK/day (≈ " + fmt(saveDay * 30.4, 0) + " SEK/month).";
  }

  function renderWarm() {
    var w = D.warm[zone] || {};
    var hourly = w.hourly || [];
    var today = w.today || {};
    $("#warm-zone").textContent = zone;
    var alert = $("#warm-alert");
    if (!hourly.length) { if (alert) alert.hidden = true; return; }
    var bills = hourly.map(function (r) { return r.bill; });
    var valid = bills.filter(function (v) { return v != null; });
    var lo = Math.min.apply(null, valid), hi = Math.max.apply(null, valid);
    var hh = function (i) { return ("0" + (hourly[i] || {}).h).slice(-2) + ":00"; };
    var c = el("warm-chart");
    if (c) c.setOption({
      animation: !reduce, grid: { left: 6, right: 10, top: 12, bottom: 4, containLabel: true },
      tooltip: {
        trigger: "axis", axisPointer: { type: "shadow" },
        backgroundColor: "#ffffff", borderColor: C.line, borderWidth: 1,
        textStyle: { color: C.ink, fontSize: 12 }, padding: [8, 12],
        formatter: function (p) {
          var r = hourly[(p[0] || {}).dataIndex] || {};
          return (r.date || "") + " " + ("0" + r.h).slice(-2) + ":00<br>Bill <b>" + fmt(r.bill, 2) +
                 "</b> SEK/kWh<br>Heat <b>" + fmt(r.heat, 0) + "</b> SEK";
        }
      },
      xAxis: {
        type: "category",
        data: hourly.map(function (r) { return ("0" + r.h).slice(-2) + ":00"; }),
        axisLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 }, axisTick: { show: false }
      },
      yAxis: { type: "value", scale: true, splitLine: { lineStyle: { color: C.line } }, axisLabel: { color: C.muted, fontSize: 11 } },
      series: [{
        name: "Bill", type: "bar", barWidth: "62%",
        data: hourly.map(function (r) {
          var t = (hi > lo && r.bill != null) ? (r.bill - lo) / (hi - lo) : 0;
          return { value: r.bill, itemStyle: { color: priceColor(t), borderRadius: [5, 5, 0, 0] } };
        })
      }]
    }, true);
    var wdw = heatWindow(bills);
    $("#warm-chips").innerHTML =
      '<span class="chip good">Best window to heat: ' + hh(wdw.from) + ' to ' + hh(wdw.to) + '</span>' +
      '<span class="chip bad">Most expensive: ' + hh(bills.indexOf(hi)) + ' (' + fmt(hi, 2) + ')</span>';
    $("#warm-note").innerHTML = "Heat in the <strong>green window</strong> and coast through the peaks. Over the next 24 hours the price you pay swings from <strong>" + fmt(lo, 2) + "</strong> to <strong>" + fmt(hi, 2) + " SEK/kWh</strong>, a <strong>" + (hi / lo).toFixed(1) + "x</strong> difference.";
    if (alert) {
      if (today.expensive && today.pct != null) {
        alert.hidden = false;
        alert.innerHTML = "⚠ <strong>Today is an expensive day.</strong> Power is about <strong>" + fmt(today.pct, 0) +
          "%</strong> above the recent average (" + fmt(today.bill, 2) + " vs " + fmt(today.recent_bill, 2) +
          " SEK/kWh). Shift heating into the cheap window <strong>" + hh(wdw.from) + " to " + hh(wdw.to) +
          "</strong> and coast through the peak.";
      } else {
        alert.hidden = true;
      }
    }
    renderWarmCost();
  }

  function initWarm() {
    ["#warm-setpoint", "#warm-outtemp"].forEach(function (sel) {
      var e = $(sel); if (e) e.addEventListener("input", renderWarmCost);
    });
  }

  function renderAll() {
    renderNow(); renderHero(); renderTrend(); renderHorizon();
    renderBill(); renderPlan(); renderZones(); renderWarm();
    renderDrivers(); renderCorr(); renderCorrNote(); renderDriverChart();
    Object.keys(charts).forEach(function (k) { charts[k].resize(); });
  }

  // ---- postcode -> zone lookup (source: Svenska kraftnat natomraden / Ei) ----
  function inRanges(v, rs) { for (var i = 0; i < rs.length; i++) if (v >= rs[i][0] && v <= rs[i][1]) return true; return false; }
  var ZONE_MAIN = { SE1: [[94, 98]], SE2: [[82, 91]], SE3: [[10, 19], [40, 78], [80, 80]], SE4: [[20, 32], [34, 39]] };
  var ZONE_DEC3 = { SE1: [[931, 939]], SE2: [[816, 817], [921, 925]], SE3: [[332, 332], [790, 797], [811, 815], [818, 819]], SE4: [[331, 331], [333, 335]] };
  var ZONE_UNDEC3 = [[330, 330], [336, 339], [798, 799], [810, 810], [920, 920], [926, 930]];
  var ZONE_DESC = { SE1: "northern Sweden", SE2: "north-central Sweden", SE3: "central Sweden (Stockholm)", SE4: "southern Sweden (Malmö)" };
  function zoneForPostcode(pc) {
    var s = String(pc || "").replace(/\D/g, "");
    if (s.length < 4) return { error: "Enter a 4-digit Swedish postcode." };
    var p2 = parseInt(s.slice(0, 2), 10), p3 = parseInt(s.slice(0, 3), 10);
    for (var z in ZONE_DEC3) if (inRanges(p3, ZONE_DEC3[z])) return { zone: z };
    if (inRanges(p3, ZONE_UNDEC3)) return { boundary: true };
    for (var z2 in ZONE_MAIN) if (inRanges(p2, ZONE_MAIN[z2])) return { zone: z2 };
    return { error: "No zone match for this postcode. Check your electricity bill (elnätsfaktura)." };
  }

  function setZone(z) {
    zone = z;
    document.querySelectorAll(".zone-nav button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-zone") === z));
    });
    renderAll();
    document.querySelectorAll("[data-reveal]").forEach(function (e) { e.classList.add("is-in"); });
    var ez = $("#est-zone"); if (ez) ez.textContent = z;
    runEstimate();
  }

  // ---- find-your-zone widget ----
  function initFinder() {
    var input = $("#pc-input"), btn = $("#pc-btn"), res = $("#pc-result");
    if (!input || !btn) return;
    function lookup() {
      var r = zoneForPostcode(input.value);
      if (r.error) { res.textContent = r.error; res.className = "finder-result is-bad"; }
      else if (r.boundary) {
        res.textContent = "This postcode is near a zone boundary. Confirm your zone on your electricity bill (elnätsfaktura).";
        res.className = "finder-result is-warn";
      } else {
        res.textContent = "You're in " + r.zone + ", " + ZONE_DESC[r.zone] + ". Charts updated below.";
        res.className = "finder-result is-ok";
        setZone(r.zone);
      }
    }
    btn.addEventListener("click", lookup);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); lookup(); } });
  }

  // ---- bill estimator ----
  function runEstimate() {
    var be = D.bill_est, out = $("#est-result"); if (!be || !out) return;
    var active = document.querySelector(".est-mode button[aria-pressed='true']");
    var mode = active ? active.getAttribute("data-mode") : "bill";
    var usage = 0, period = 1;
    if (mode === "usage") {
      var uv = parseFloat($("#est-usage").value) || 0;
      period = parseInt($("#est-usage-period").value, 10) || 1;
      usage = uv / period;
    } else {
      var bill = parseFloat($("#est-bill").value) || 0;
      period = parseInt($("#est-period").value, 10) || 1;
      var mp = (be.monthly || {})[zone] || {};
      var keys = Object.keys(mp).sort();
      var complete = keys.slice(0, -1);
      var refKeys = complete.slice(-period);
      var refPrice = refKeys.length ? refKeys.reduce(function (s, k) { return s + mp[k]; }, 0) / refKeys.length : 0;
      usage = refPrice ? (bill / period) / refPrice : 0;
    }
    if (!usage || usage <= 0) {
      out.innerHTML = '<p class="est-hint">Enter your ' + (mode === "usage" ? "monthly usage" : "last bill") + ' to see an estimate.</p>';
      return;
    }
    var months = ((be.forecast || {})[zone] || {}).months || [];
    var n = (period >= 3) ? 3 : 2;   // a quarterly bill is forecast for 3 months
    var shown = months.slice(0, n);
    var html = shown.map(function (m) {
      var range = (m.p10 != null && m.p90 != null)
        ? ' · range ' + fmt(usage * m.p10, 0) + ' to ' + fmt(usage * m.p90, 0) : '';
      return '<div class="est-row"><div><p class="est-k">' + (m.label || "") + '</p>' +
        '<p class="est-sub">at ' + fmt(m.price, 2) + ' SEK/kWh' + range + '</p></div>' +
        '<p class="est-v tnum">' + fmt(usage * (m.price || 0), 0) + '<small>SEK</small></p></div>';
    }).join("");
    if (n >= 3) {
      var total = shown.reduce(function (s, m) { return s + usage * (m.price || 0); }, 0);
      html += '<div class="est-row est-total"><div><p class="est-k">Next ' + n + ' months</p>' +
        '<p class="est-sub">estimated total</p></div>' +
        '<p class="est-v tnum">' + fmt(total, 0) + '<small>SEK</small></p></div>';
    }
    html += '<p class="est-usage">Based on about ' + fmt(usage, 0) + ' kWh per month in ' + zone + '. Assumptions: steady usage, no fixed grid fee.</p>';
    out.innerHTML = html;
    var h2 = $("#est-h2");
    if (h2) h2.textContent = (n >= 3) ? "What will you pay over the next " + n + " months?" : "What will you pay this month and next?";
  }
  function initEstimator() {
    var go = $("#est-go"); if (!go) return;
    document.querySelectorAll(".est-mode button").forEach(function (b) {
      b.addEventListener("click", function () {
        var mode = b.getAttribute("data-mode");
        document.querySelectorAll(".est-mode button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        $("#field-bill").hidden = (mode !== "bill");
        $("#field-period").hidden = (mode !== "bill");
        $("#field-usage").hidden = (mode !== "usage");
        $("#field-usage-period").hidden = (mode !== "usage");
        runEstimate();
      });
    });
    go.addEventListener("click", runEstimate);
  }

  // ---- zone selector ----
  document.querySelectorAll(".zone-nav button").forEach(function (btn) {
    btn.addEventListener("click", function () { setZone(btn.getAttribute("data-zone")); });
  });

  // ---- footer ----
  $("#foot-sources").innerHTML = (D.meta.sources || []).map(function (s) { return "<li>" + s + "</li>"; }).join("");
  $("#foot-generated").textContent = D.meta.generated_at || "·";

  // ---- motion: a staggered entrance (native scroll; never leaves content hidden) ----
  function initMotion() {
    document.documentElement.classList.add("js-motion");
    var els = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
    if (reduce) { els.forEach(function (e) { e.classList.add("is-in"); }); return; }
    function revealAll() {
      els.forEach(function (e, i) {
        e.style.transitionDelay = Math.min(i, 12) * 55 + "ms";
        e.classList.add("is-in");
      });
    }
    if (document.readyState === "complete") revealAll();
    else window.addEventListener("load", revealAll);
    setTimeout(revealAll, 1200); // safety: never leave content hidden
  }

  function initPlanView() {
    var seg = $("#plan-view-seg"); if (!seg) return;
    seg.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        seg.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        planView = b.getAttribute("data-v");
        renderPlan();
      });
    });
  }

  // ---- boot ----
  renderAll();
  renderDvSeg();
  initFinder();
  initEstimator();
  initSlicer();
  initPlanView();
  initWarm();
  initMotion();
  window.addEventListener("resize", function () {
    Object.keys(charts).forEach(function (k) { charts[k].resize(); });
  });
})();
