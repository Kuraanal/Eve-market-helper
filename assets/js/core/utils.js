const Utils = {
  formatISK(num) {
    if (!num) return '0 ISK';
    const abs = Math.abs(num);
    if (abs >= 1e9) return (num / 1e9).toFixed(2) + 'B ISK';
    if (abs >= 1e6) return (num / 1e6).toFixed(2) + 'M ISK';
    if (abs >= 1e3) return (num / 1e3).toFixed(2) + 'K ISK';
    return num.toLocaleString() + ' ISK';
  },

  parseItemList(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    const items = [];

    for (let line of lines) {
      if (/^(Item|Type|Required|Minerals|Blueprint|Name)/i.test(line)) continue;

      let name = '', qty = 0;

      const spaceMatch = line.match(/^(.+?)\s+([\d,.]+)$/);
      if (spaceMatch) {
        name = spaceMatch[1].trim();
        qty = parseInt(spaceMatch[2].replace(/,/g, ''));
      } else if (line.includes(' x ')) {
        const xMatch = line.match(/^([\d,.]+)\s*x\s+(.+)$/i);
        if (xMatch) {
          qty = parseInt(xMatch[1].replace(/,/g, ''));
          name = xMatch[2].trim();
        }
      }

      name = name.replace(/\s+Blueprint$/i, '').trim();
      if (name && qty > 0) items.push({ name, qty });
    }
    return items;
  }
};