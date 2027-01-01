import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPhoneLookupVariants,
  findAdminProfileById,
  findAdminProfileByPhone,
  isAdminProfilePeer,
  PERMANENT_ADMIN_PROFILES,
  WEBSITE_PROFILE_BRAND_NAME,
} from './adminProfiles';
import { dedupePhoneBookEntries, parseVCardText } from './phoneContacts';

test('defines exact 3 permanent Jordan admin profiles with NUSRAT JAHAN brand', () => {
  assert.equal(WEBSITE_PROFILE_BRAND_NAME, 'NUSRAT JAHAN');
  assert.equal(PERMANENT_ADMIN_PROFILES.length, 3);
  assert.equal(PERMANENT_ADMIN_PROFILES[0].displayName, 'নুসরাত');
  assert.equal(PERMANENT_ADMIN_PROFILES[1].displayName, 'লাবনী');
  assert.equal(PERMANENT_ADMIN_PROFILES[2].displayName, 'ইসরাত জাহান');
  for (const p of PERMANENT_ADMIN_PROFILES) {
    assert.equal(p.countryCode, 'JO');
    assert.equal(p.dialCode, '+962');
  }
});

test('matches all 3 admin numbers regardless of Jordan/BD/local prefix', () => {
  assert.equal(findAdminProfileByPhone('01780102623')?.displayName, 'নুসরাত');
  assert.equal(findAdminProfileByPhone('+9621780102623')?.displayName, 'নুসরাত');
  assert.equal(findAdminProfileByPhone('+880 1780-102623')?.displayName, 'নুসরাত');
  assert.equal(findAdminProfileByPhone('01721815747')?.displayName, 'লাবনী');
  assert.equal(findAdminProfileByPhone('+9621721815747')?.displayName, 'লাবনী');
  assert.equal(findAdminProfileByPhone('0175657239')?.displayName, 'ইসরাত জাহান');
  assert.equal(findAdminProfileByPhone('+962175657239')?.displayName, 'ইসরাত জাহান');
  assert.equal(findAdminProfileByPhone('01911223344'), null);
});

test('isAdminProfilePeer isolates regular users from website sync', () => {
  const admin = findAdminProfileById('admin_9621780102623');
  assert.ok(admin);
  assert.equal(isAdminProfilePeer({ id: admin.id, phone: admin.phone }), true);
  assert.equal(isAdminProfilePeer({ id: 'p_8801911223344', phone: '+8801911223344' }), false);
});

test('buildPhoneLookupVariants generates local and international variants', () => {
  const v = buildPhoneLookupVariants('+962 1780102623');
  assert.ok(v.includes('01780102623'));
  assert.ok(v.includes('1780102623'));
  assert.ok(v.includes('9621780102623'));
});

test('parseVCardText parses vCard entries and deduplicates by trailing phone digits', () => {
  const vcf = `BEGIN:VCARD
VERSION:3.0
FN:Nusrat
TEL;TYPE=CELL:01780102623
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Nusrat Dup
TEL;TYPE=CELL:+9621780102623
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Karim
TEL;TYPE=CELL:+8801912345678
END:VCARD`;
  const list = parseVCardText(vcf);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, 'Karim');
  assert.equal(list[1].name, 'Nusrat');

  const deduped = dedupePhoneBookEntries([
    { id: '1', name: 'A', phone: '01780102623', digits: '01780102623' },
    { id: '2', name: 'B', phone: '+9621780102623', digits: '9621780102623' },
  ]);
  assert.equal(deduped.length, 1);
});
