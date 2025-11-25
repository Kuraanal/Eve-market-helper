const ESI = {
  BASE: 'https://esi.evetech.net/latest',

  // Resolve names AND immediately store them in ItemCache (no separate names: key)
  async resolveNames(names) {
    if (!names || names.length === 0) return [];

    const results = [];

    // Process one by one to avoid hitting ESI rate limits and ensure proper caching
    for (const name of names) {
      // Check if we already know this name → skip ESI call
      let found = false;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('item:')) {
          try {
            const item = JSON.parse(localStorage.getItem(key) || '{}');
            if (item.name === name) {
              results.push({ id: parseInt(key.split(':')[1]), name });
              found = true;
              break;
            }
          } catch {}
        }
      }
      if (found) continue;

      // Not in cache → resolve via ESI
      const res = await fetch(`${this.BASE}/universe/ids/?datasource=tranquility`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify([name])
      });

      if (!res.ok) continue;
      const json = await res.json();
      const item = json.inventory_types?.[0];
      if (!item) continue;

      // Save name immediately in ItemCache
      ItemCache.set(item.id, { name: item.name, prices: {} });
      results.push(item);
    }

    return results;
  },

  // Get prices — uses only ItemCache
  async getPrices(typeId, regionId) {
    const cached = ItemCache.get(typeId);
    const regionKey = regionId.toString();

    // Return cached if fresh
    if (cached?.prices?.[regionKey]?.buy !== undefined && 
        cached?.prices?.[regionKey]?.sell !== undefined) {
      return cached.prices[regionKey];
    }

    // Fetch both
    const [buyPrice, sellPrice] = await Promise.all([
      this._fetchOrderPrice(regionId, typeId, 'buy'),
      this._fetchOrderPrice(regionId, typeId, 'sell')
    ]);

    // Update cache
    ItemCache.updatePrices(typeId, {
      [regionKey]: { buy: buyPrice, sell: sellPrice }
    });

    return { buy: buyPrice, sell: sellPrice };
  },

  async _fetchOrderPrice(regionId, typeId, orderType) {
    const url = `${this.BASE}/markets/${regionId}/orders/?datasource=tranquility&type_id=${typeId}&order_type=${orderType}`;
    try {
      const res = await fetch(url);
      if (!res.ok) return 0;
      const orders = await res.json();

      const valid = orders
        .filter(o => o.volume_remain > 0)
        .sort((a, b) => orderType === 'buy' ? b.price - a.price : a.price - b.price);

      if (!valid.length) return 0;
      return valid.slice(0, 5).reduce((sum, o) => sum + o.price, 0) / 5;
    } catch (e) {
      console.warn('ESI fetch failed:', typeId, regionId, orderType);
      return 0;
    }
  }
};