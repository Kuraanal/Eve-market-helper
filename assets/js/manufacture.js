document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const status = $('status');
  const results = $('results');
  const itemTitle = $('itemTitle');
  const summary = $('summary');
  const materialBody = $('materialBody');
  const totalCostEl = $('totalCost');
  const bestBuyRegionEl = $('bestBuyRegion');
  const profitBox = $('profitBox');

  const MAJOR_HUBS = ["10000002", "10000043", "10000032", "10000030", "10000042"];

  $('calculateBtn').addEventListener('click', async () => {
    const raw = $('industryPaste').value.trim();
    if (!raw) return setStatus('Paste your industry job first', 'error');

    setStatus('Parsing job...', 'loading');
    results.classList.add('hidden');

    const job = parseIndustryPaste(raw);
    if (!job) return setStatus('Could not parse job. Check format.', 'error');

    itemTitle.textContent = job.itemName + (job.runs > 1 ? ` ×${job.runs}` : '');

    setStatus(`Resolving ${job.materials.length} materials...`, 'loading');
    const names = job.materials.map(m => m.name);
    const resolved = await ESI.resolveNames(names);
    const idMap = Object.fromEntries(resolved.map(r => [r.name, r.id]));

    const validMaterials = job.materials
      .map(mat => ({ ...mat, id: idMap[mat.name] }))
      .filter(m => m.id);

    if (validMaterials.length === 0) return setStatus('No materials recognized', 'error');

    // === REGIONS ===
    let regions = MAJOR_HUBS.slice();
    const custom = $('customRegion').value.trim();
    if (custom && /^\d+$/.test(custom) && !regions.includes(custom)) {
      regions.push(custom);
    }

    setStatus(`Fetching prices from ${regions.length} region(s)...`, 'loading');

    // Fetch prices
    const prices = {};
    for (const region of regions) {
      prices[region] = {};
      for (const mat of validMaterials) {
        const { sell } = await ESI.getPrices(mat.id, region);
        prices[region][mat.id] = sell || 0;
      }
    }

    const regionNamesMap = await RegionCache.getNames(regions);
    const regionNames = regions.map(r => regionNamesMap[r]);

    // === SELL PRICE (live Jita if blank) ===
    let sellPricePerUnit = 0;
    const manualSell = $('sellPrice').value.trim().replace(/,/g, '');
    if (manualSell && /^\d+$/.test(manualSell)) {
      sellPricePerUnit = parseInt(manualSell) / job.runs;
    } else {
      const productResolved = await ESI.resolveNames([job.itemName]);
      if (productResolved[0]) {
        const { sell } = await ESI.getPrices(productResolved[0].id, "10000002");
        sellPricePerUnit = sell || 0;
      }
    }

    renderResults(job, validMaterials, prices, regions, regionNames, sellPricePerUnit);
    setStatus('Complete! o7', 'success');
  });

  function renderResults(job, materials, prices, regions, regionNames, sellPricePerUnit) {
    let bestTotalCost = Infinity;
    let bestRegion = '';
    const regionTotals = {};

    regions.forEach(r => regionTotals[r] = job.jobCost);

    const rows = materials.map(mat => {
      let bestPrice = Infinity;
      let bestHub = '';
      let bestMatCost = Infinity;

      regions.forEach((region, i) => {
        const price = prices[region][mat.id] || 0;
        const cost = price * mat.required;
        regionTotals[region] += cost;

        if (price < bestPrice) {
          bestPrice = price;
          bestHub = regionNames[i];
          bestMatCost = cost;
        }
      });

      if (regionTotals[regions[0]] < bestTotalCost) {
        bestTotalCost = regionTotals[regions[0]];
        bestRegion = regionNames[0];
      }

      return `<tr>
        <td><strong>${mat.name}</strong></td>
        <td>${mat.required.toLocaleString()}</td>
        <td>${bestPrice.toFixed(2)}</td>
        <td>${Utils.formatISK(bestMatCost)}</td>
        <td><strong>${bestHub}</strong></td>
      </tr>`;
    }).join('');

    // Find best region overall
    Object.entries(regionTotals).forEach(([region, cost]) => {
      if (cost < bestTotalCost) {
        bestTotalCost = cost;
        bestRegion = regionNames[regions.indexOf(region)];
      }
    });

    const revenue = sellPricePerUnit * job.runs;
    const profit = revenue - bestTotalCost;
    const profitPerUnit = profit / job.runs;
    const hours = job.duration ? parseDuration(job.duration) : 1;
    const profitPerHour = profit / hours;

    materialBody.innerHTML = rows;
    totalCostEl.textContent = Utils.formatISK(bestTotalCost);
    bestBuyRegionEl.textContent = bestRegion;

    summary.innerHTML = `
      <strong>Runs:</strong> ${job.runs} |
      <strong>Job Cost:</strong> ${Utils.formatISK(job.jobCost)} |
      <strong>Duration:</strong> ${job.duration} |
      <strong>Sell Price/Unit:</strong> ${Utils.formatISK(sellPricePerUnit)}
    `;

    profitBox.innerHTML = `
      <div style="font-size:2em;margin-bottom:0.5em;">
        TOTAL PROFIT: <strong style="color:${profit >= 0 ? '#27ae60' : '#e74c3c'};">${Utils.formatISK(profit)} ISK</strong>
      </div>
      <div>Profit per unit: ${Utils.formatISK(profitPerUnit)} ISK</div>
      <div>Profit/hour: ${Utils.formatISK(profitPerHour)} ISK</div>
      <div style="margin-top:1rem;font-size:1.6em;">
        BUY MATERIALS IN: <strong>${bestRegion}</strong>
      </div>
    `;

    // Shopping list
    $('copyShoppingList').onclick = () => {
      const list = materials.map(m => `${m.name}\t${m.required}`).join('\n');
      navigator.clipboard.writeText(list).then(() => {
        alert('Shopping list copied to clipboard!');
      });
    };

    results.classList.remove('hidden');
  }

    function parseIndustryPaste(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 5) return null;

    let itemName = '';
    let runs = 1;
    let jobCost = 0;
    let duration = '';
    const materials = [];
    let inMaterials = false;

    for (let line of lines) {
        // First line: "Relic Analyzer I Blueprint	22178" → split by tab or multiple spaces
        if (!itemName) {
        const parts = line.split(/\s{2,}|\t+/); // handles tabs AND multiple spaces
        if (parts.length >= 2 && /^\d+$/.test(parts[parts.length - 1])) {
            itemName = parts.slice(0, -1).join(' ').replace(/\s+Blueprint$/i, '').trim();
        }
        continue;
        }

        // Job Cost
        if (line.includes('Job Cost')) {
        const match = line.match(/[\d,]+/);
        if (match) jobCost = parseInt(match[0].replace(/,/g, ''));
        continue;
        }

        // Duration
        if (line.startsWith('Duration')) {
        duration = line.replace(/Duration\s+/i, '').trim();
        continue;
        }

        // Runs
        if (line.toLowerCase().includes('runs')) {
        const match = line.match(/runs\s+(\d+)/i);
        if (match) runs = parseInt(match[1]);
        continue;
        }

        // Start of materials section
        if (line === 'Minerals' || (line.includes('Item') && line.includes('Required'))) {
        inMaterials = true;
        continue;
        }

        // Parse material lines (tab or space separated)
        if (inMaterials && line.match(/^\w/)) {
        // Split by tab or 2+ spaces
        const parts = line.split(/\t+|\s{2,}/).map(p => p.trim()).filter(Boolean);
        if (parts.length >= 4) {
            const name = parts[0];
            const qtyStr = parts[1].replace(/,/g, '');
            const qty = parseInt(qtyStr);
            if (!isNaN(qty)) {
            materials.push({ name, required: qty });
            }
        }
        }
    }

    if (!itemName || materials.length === 0) return null;

    return { itemName, runs, jobCost, duration, materials };
    }

  function parseDuration(str) {
    const parts = str.match(/(\d+)d.*?(\d+)h.*?(\d+)m.*?(\d+)s/);
    if (!parts) return 1;
    const [_, d, h, m, s] = parts;
    return (parseInt(d || 0) * 24) + parseInt(h || 0) + (parseInt(m || 0) / 60) + (parseInt(s || 0) / 3600);
  }

  function setStatus(msg, type = '') {
    status.textContent = msg;
    status.className = 'status ' + type;
  }
});