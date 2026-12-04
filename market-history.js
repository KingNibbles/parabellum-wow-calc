(() => {
  "use strict";
  const cache = new Map();
  const week = 7 * 86400;
  const maxGap = 90 * 60;
  const axisDate = new Intl.DateTimeFormat(undefined, {month: "short", day: "numeric"});
  const pointDate = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
  });

  // Work in a normalized viewBox so the labels can stay readable at phone widths.
  function chart(points, field, start, end, title, klass, format, empty) {
    const values = points.map(row => row[field]).filter(v => v !== null);
    if (!values.length) return `<section class="history-chart ${klass}"><h4>${title}</h4><p>${empty}</p></section>`;
    const lo = Math.min(...values), hi = Math.max(...values);
    const floor = hi === lo ? Math.max(0, lo - 1) : lo;
    const ceiling = hi === lo ? hi + 1 : hi;
    const x = ts => 5 + 710 * (ts - start) / (end - start);
    const y = v => 94 - 88 * (v - floor) / (ceiling - floor);
    let path = "", last = null;
    const dots = [];
    points.forEach(row => {
      const value = row[field];
      if (value === null) {
        last = null;
        return;
      }
      const cx = x(row[0]).toFixed(2), cy = y(value).toFixed(2);
      const newSegment = last === null || row[0] - last[0] > maxGap;
      path += `${newSegment ? "M" : "L"}${cx},${cy} `;
      dots.push({cx, cy, segmentStart: newSegment});
      last = row;
    });
    const marks = dots.map((d, i) => d.segmentStart
      && (!dots[i + 1] || dots[i + 1].segmentStart)
      ? `<path class="history-dot" d="M${d.cx},${d.cy}h.1"/>` : "").join("");
    return `<section class="history-chart ${klass}">
      <h4>${title}</h4>
      <div class="history-plot">
        <div class="history-axis" aria-hidden="true"><span>${format(ceiling)}</span><span>${format(floor)}</span></div>
        <svg viewBox="0 0 720 100" preserveAspectRatio="none" role="img" aria-label="${title} over the past 7 days">
          <path class="history-grid" d="M5,6H715 M5,50H715 M5,94H715 M5,6V94 M360,6V94 M715,6V94"/>
          <path class="history-line" d="${path}"/>${marks}
          <line class="history-selected" x1="0" y1="6" x2="0" y2="94" hidden/>
        </svg>
      </div>
    </section>`;
  }

  function render(mount, item, bundle, formatPrice) {
    const end = bundle.snapshot, start = end - week;
    const readings = new Map((bundle.items[item] || []).map(([i, price, stock]) => [i, [price, stock]]));
    const points = bundle.times.flatMap((ts, i) => ts < start || ts > end ? []
      : [[ts, ...(readings.get(i) || [null, null])]]);
    const hasPrice = points.some(row => row[1] !== null);
    const hasStock = points.some(row => row[2] !== null);
    const formatStock = n => n.toLocaleString();
    const date = ts => axisDate.format(ts * 1000);
    mount.innerHTML = `<div class="history-header">
        <div><div class="panel-label">Market history</div><strong>7-day trend</strong></div>
        <span>Auction snapshots</span>
      </div>
      ${chart(points, 1, start, end, "Lowest listed price per item", "history-price", formatPrice, "No recorded prices in this window.")}
      ${chart(points, 2, start, end, "Units listed", "history-stock", formatStock, "Stock history starts when the next complete snapshot is recorded.")}
      ${hasPrice || hasStock ? `<div class="history-dates" aria-hidden="true"><span>${date(start)}</span><span>${date((start + end) / 2)}</span><span>${date(end)}</span></div>
      <label class="history-scrub">Explore snapshots
        <input type="range" min="0" max="${points.length - 1}" step="1" value="${points.length - 1}" ${points.length === 1 ? "disabled" : ""}>
      </label><output class="history-readout"></output>` : ""}
      <p class="history-note">Gaps mean no usable reading was recorded. Listed prices and quantities are not sales.</p>`;
    const slider = mount.querySelector("input");
    if (slider) {
      const output = mount.querySelector("output");
      const lines = mount.querySelectorAll(".history-selected");
      const update = () => {
        const [ts, price, stock] = points[Number(slider.value)];
        const x = 5 + 710 * (ts - start) / week;
        const text = `${pointDate.format(ts * 1000)} · Lowest: ${price === null ? "–" : formatPrice(price)} · Listed: ${stock === null ? "–" : formatStock(stock)}`;
        output.textContent = text;
        slider.setAttribute("aria-valuetext", text);
        for (const marker of lines) {
          marker.setAttribute("x1", x);
          marker.setAttribute("x2", x);
          marker.removeAttribute("hidden");
        }
      };
      slider.addEventListener("input", update);
      update();
    }
  }

  async function mountChart(mount, item, snapshot, formatPrice) {
    if (!snapshot) {
      mount.textContent = "Market history will appear after the next auction refresh.";
      return;
    }
    const shard = Number(item) % 32;
    const key = `${snapshot}:${shard}`;
    if (!cache.has(key)) {
      const request = fetch(`auction-history/${shard}.json?v=${snapshot}`)
        .then(response => {
          if (!response.ok) throw new Error("History unavailable");
          return response.json();
        }).then(bundle => {
          if (bundle.snapshot !== snapshot || !Array.isArray(bundle.times) || !bundle.items) {
            throw new Error("History version mismatch");
          }
          return bundle;
        }).catch(error => {
          cache.delete(key);
          throw error;
        });
      cache.set(key, request);
    }
    try {
      const bundle = await cache.get(key);
      if (mount.isConnected) render(mount, item, bundle, formatPrice);
    } catch {
      if (mount.isConnected) mount.textContent = "Couldn’t load market history. Close and reopen the item to retry.";
      mount.dataset.loaded = "";
    }
  }
  window.ParabellumHistory = {mountChart};
})();
