document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const status = $('status');
  const results = $('results');
  const tableHeader = $('tableHeader');
  const tableBody = $('tableBody');
  const summary = $('summary');
  const bestSell = $('bestSell');

  const MAJOR_HUBS = {
    "10000002": "The Forge",      // Jita
    "10000043": "Domain",         // Amarr
    "10000032": "Sinq Laison",    // Dodixie
    "10000030": "Heimatar",       // Rens
    "10000042": "Metropolis"      // Hek
  };

  $('calculateBtn').addEventListener('click', async () => {
    const raw = $('itemList').value.trim();
    if (!raw) {
      status.className = 'status error';
      status.textContent = 'Paste your item list first';
      return;
    }

    status.className = 'status loading';
    status.textContent = 'Parsing items...';
    results.classList.add('hidden');

    const items = Utils.parseItemList(raw);
    if (items.length === 0) {
      status.className = 'status error';
      status.textContent = 'No valid items found';
      return;
    }

    status.textContent = `Resolving ${items.length} item names...`;
    const uniqueNames = [...new Set(items.map(i => i.name))];
    const resolved = await ESI.resolveNames(uniqueNames);
    const idMap = Object.fromEntries(resolved.map(r => [r.name, r.id]));

    const validItems = items
      .map(item => ({ ...item, id: idMap[item.name] }))
      .filter(i => i.id);

    if (validItems.length === 0) {
      status.className = 'status error';
      status.textContent = 'No items recognized';
      return;
    }

    // === REGION SELECTION ===
    let regions = Array.from($('regionList').selectedOptions).map(o => o.value);
    const customRegionInput = $('customRegion').value.trim();
    if (customRegionInput && /^\d+$/.test(customRegionInput)) {
      const customId = customRegionInput;
      if (!regions.includes(customId)) regions.push(customId);
    }

    if (regions.length === 0) {
      status.className = 'status error';
      status.textContent = 'Select at least one region';
      return;
    }

    // === FETCH REGION NAMES (single key cache) ===
    status.textContent = 'Loading region names...';
    const regionNamesMap = await RegionCache.getNames(regions);
    const regionNames = regions.map(r => regionNamesMap[r]);

    const priceType = $('priceType').value;
    status.textContent = `Fetching ${priceType} prices from ${regions.length} region(s)...`;

    const prices = {};
    for (const region of regions) {
      prices[region] = {};
      for (const item of validItems) {
        const { buy, sell } = await ESI.getPrices(item.id, region);
        prices[region][item.id] = priceType === 'buy' ? buy : sell;
      }
    }

    renderResults(validItems, prices, regions, regionNames, priceType);
    status.className = 'status success';
    status.textContent = 'Complete! o7';
  });

  function renderResults(items, prices, regions, regionNames, priceType) {
    const totals = {};
    regions.forEach(r => totals[r] = 0);

    let bestTotalValue = 0;
    let bestRegionName = '';

    const rows = items.map(item => {
      let row = `<tr>
        <td><strong>${item.name}</strong></td>
        <td>${item.qty.toLocaleString()}</td>`;

      let bestUnitPrice = 0;
      let bestUnitHub = '';
      let bestItemValue = 0;
      let bestValueHub = '';

      regions.forEach((region, i) => {
        const unitPrice = prices[region][item.id] || 0;
        const totalValue = unitPrice * item.qty;
        totals[region] += totalValue;

        if (unitPrice > bestUnitPrice) {
          bestUnitPrice = unitPrice;
          bestUnitHub = regionNames[i];
        }
        if (totalValue > bestItemValue) {
          bestItemValue = totalValue;
          bestValueHub = regionNames[i];
        }

        row += `<td>${Utils.formatISK(totalValue)}<br><small>${unitPrice.toFixed(2)} ISK/unit</small></td>`;
      });

      row += `<td class="best-hub" style="font-weight:bold;">
        ${bestUnitPrice.toFixed(2)} ISK/unit<br><small>${bestUnitHub}</small>
      </td>`;
      row += `<td class="best-hub">
        ${Utils.formatISK(bestItemValue)}<br><small>${bestValueHub}</small>
      </td></tr>`;

      return row;
    }).join('');

    Object.entries(totals).forEach(([region, value]) => {
      if (value > bestTotalValue) {
        bestTotalValue = value;
        bestRegionName = regionNames[regions.indexOf(region)];
      }
    });

    tableHeader.innerHTML = `
      <tr>
        <th>Item</th>
        <th>Qty</th>
        ${regionNames.map(name => `<th>${name}</th>`).join('')}
        <th>Best Unit Price</th>
        <th>Best Total</th>
      </tr>`;

    tableBody.innerHTML = rows;
    summary.innerHTML = `<strong>Total Value:</strong> ${Utils.formatISK(bestTotalValue)} ISK`;
    bestSell.innerHTML = `
      <strong>BEST PLACE TO ${priceType === 'buy' ? 'BUY FROM' : 'SELL TO'}:</strong><br>
      <span style="font-size:1.8em;color:#27ae60;">${bestRegionName}</span><br>
      ${Utils.formatISK(bestTotalValue)}
    `;
    // bestSell.style.background = priceType === 'buy' ? '#e8f5e8' : '#fff3cd';

    results.classList.remove('hidden');
  }
});