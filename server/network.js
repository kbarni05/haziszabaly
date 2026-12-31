import os from 'node:os';

const VIRTUAL_PATTERN = /(vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|loopback|tailscale|zerotier|hamachi|nordlynx|wireguard|bluetooth|npcap)/i;
const WIFI_PATTERN = /(wi-?fi|wlan|wireless|airport|en0)/i;

/**
 * Return ranked LAN IPv4 addresses so phones on the same Wi-Fi connect on the first try.
 */
export function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue; // link-local APIPA

      const isVirtual = VIRTUAL_PATTERN.test(name);
      const isWifi = WIFI_PATTERN.test(name);
      const isPrivateLan =
        info.address.startsWith('192.168.') ||
        info.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(info.address);

      let score = 0;
      if (isPrivateLan) score += 50;
      if (isWifi) score += 30;
      if (!isVirtual) score += 40;
      if (info.address.startsWith('192.168.')) score += 15;

      candidates.push({
        name,
        address: info.address,
        isVirtual,
        isWifi,
        score
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

export function getPrimaryLanIp() {
  const list = getLanAddresses();
  return list.length > 0 ? list[0].address : 'localhost';
}
