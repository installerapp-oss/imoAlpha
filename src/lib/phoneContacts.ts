export interface PhoneBookEntry {
  id: string;
  name: string;
  phone: string;
  digits: string;
}

export function normalizeBookPhone(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 6) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function dedupePhoneBookEntries(entries: PhoneBookEntry[]): PhoneBookEntry[] {
  const seen = new Set<string>();
  const out: PhoneBookEntry[] = [];
  for (const e of entries) {
    const cleanPhone = normalizeBookPhone(e.phone);
    if (!cleanPhone) continue;
    const digits = cleanPhone.replace(/\D/g, '');
    const key = digits.length >= 9 ? digits.slice(-9) : digits;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: e.id || `pb_${key}`,
      name: (e.name || cleanPhone).trim().slice(0, 64),
      phone: cleanPhone,
      digits,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Parses standard Android/iOS vCard (.vcf) files cleanly without external packages.
 */
export function parseVCardText(vcardText: string): PhoneBookEntry[] {
  const unfolded = vcardText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const blocks = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const entries: PhoneBookEntry[] = [];

  blocks.forEach((block, blockIdx) => {
    const lines = block.split(/\r?\n/);
    let fullName = '';
    const phones: string[] = [];

    for (const line of lines) {
      if (/^FN[;:]/i.test(line)) {
        const val = line.split(':').slice(1).join(':').trim();
        if (val) fullName = val;
      } else if (/^N[;:]/i.test(line) && !fullName) {
        const raw = line.split(':').slice(1).join(':').trim();
        const parts = raw.split(';').map((p) => p.trim()).filter(Boolean);
        if (parts.length > 0) fullName = parts.reverse().join(' ');
      } else if (/^TEL[;:]/i.test(line)) {
        const tel = line.split(':').slice(1).join(':').trim();
        const norm = normalizeBookPhone(tel);
        if (norm) phones.push(norm);
      }
    }

    phones.forEach((phone, idx) => {
      const digits = phone.replace(/\D/g, '');
      entries.push({
        id: `vcf_${blockIdx}_${idx}_${digits.slice(-6)}`,
        name: (fullName || phone).slice(0, 64),
        phone,
        digits,
      });
    });
  });

  return dedupePhoneBookEntries(entries);
}
