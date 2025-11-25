const ItemCache = {
  TTL: 1 * 24 * 60 * 60 * 1000, // 7 days

  // Get full cached item by typeID
  get(typeId) {
    try {
      const raw = localStorage.getItem(`item:${typeId}`);
      if (!raw) return null;

      const obj = JSON.parse(raw);
      if (Date.now() - (obj.updated || 0) > this.TTL) {
        localStorage.removeItem(`item:${typeId}`);
        return null;
      }
      return obj;
    } catch (e) {
      console.warn('Cache read error for', typeId, e);
      return null;
    }
  },

  // Save complete item object
  set(typeId, data) {
    try {
      const payload = {
        ...data,
        updated: Date.now()
      };
      localStorage.setItem(`item:${typeId}`, JSON.stringify(payload));
    } catch (e) {
      console.warn('localStorage full – clearing oldest items');
      this.clearOldest(200);
      // Try once more
      try {
        localStorage.setItem(`item:${typeId}`, JSON.stringify({ ...data, updated: Date.now() }));
      } catch {}
    }
  },

  // Update only prices for specific regions (merge with existing)
  updatePrices(typeId, newRegionPrices) {
    const existing = this.get(typeId) || { name: '', prices: {} };
    existing.prices = { ...existing.prices, ...newRegionPrices };
    existing.updated = Date.now();
    this.set(typeId, existing);
  },

  // Optional: clear oldest entries when storage is full
  clearOldest(keep = 200) {
    const entries = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('item:')) {
        try {
          const data = JSON.parse(localStorage.getItem(key) || '{}');
          entries.push({ key, updated: data.updated || 0 });
        } catch {}
      }
    }
    entries
      .sort((a, b) => a.updated - b.updated)
      .slice(0, entries.length - keep)
      .forEach(e => localStorage.removeItem(e.key));
  }
};

const RegionCache = {
  CACHE_KEY: 'regions:all',

  // Load entire region map from localStorage
  getAll() {
    try {
      const raw = localStorage.getItem(this.CACHE_KEY);
      if (!raw) return {};
      const data = JSON.parse(raw);
      // Convert array back to object: { "10000002": "The Forge", ... }
      return Object.fromEntries(data.regions.map(r => [r.id, r.name]));
    } catch (e) {
      console.warn('Failed to read region cache');
      return {};
    }
  },

  // Save entire region map
  saveAll(map) {
    const array = Object.entries(map).map(([id, name]) => ({ id, name }));
    localStorage.setItem(this.CACHE_KEY, JSON.stringify({ regions: array }));
  },

  // Get name for one region (cached or fetch)
  async getName(regionId) {
    const all = this.getAll();
    if (all[regionId]) return all[regionId];

    // Fetch and update
    const name = await this._fetchAndCache([regionId]);
    return name[regionId] || `Region ${regionId}`;
  },

  // Get names for multiple regions (bulk, smart)
  async getNames(regionIds) {
    const all = this.getAll();
    const missing = regionIds.filter(id => !all[id]);
    const result = { ...all };

    if (missing.length > 0) {
      const fetched = await this._fetchAndCache(missing);
      Object.assign(result, fetched);
      this.saveAll(result);
    }

    // Fallback for any still missing
    regionIds.forEach(id => {
      if (!result[id]) result[id] = `Region ${id}`;
    });

    return result;
  },

  // Internal: fetch missing regions and return { id: name }
  async _fetchAndCache(missingIds) {
    const results = {};
    await Promise.all(
      missingIds.map(async (id) => {
        try {
          const res = await fetch(`https://esi.evetech.net/latest/universe/regions/${id}/?datasource=tranquility`);
          if (res.ok) {
            const data = await res.json();
            results[id] = data.name || `Region ${id}`;
          } else {
            results[id] = `Region ${id}`;
          }
        } catch (e) {
          results[id] = `Region ${id}`;
        }
      })
    );
    return results;
  }
};