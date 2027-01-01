export interface CountryOption {
  code: string;
  name: string;
  nameBn: string;
  dialCode: string;
  flag: string;
}

export const COUNTRIES: CountryOption[] = [
  { code: 'SA', name: 'Saudi Arabia', nameBn: 'সৌদি আরব', dialCode: '+966', flag: '🇸🇦' },
  { code: 'BD', name: 'Bangladesh', nameBn: 'বাংলাদেশ', dialCode: '+880', flag: '🇧🇩' },
  { code: 'AE', name: 'United Arab Emirates', nameBn: 'সংযুক্ত আরব আমিরাত', dialCode: '+971', flag: '🇦🇪' },
  { code: 'QA', name: 'Qatar', nameBn: 'কাতার', dialCode: '+974', flag: '🇶🇦' },
  { code: 'KW', name: 'Kuwait', nameBn: 'কুয়েত', dialCode: '+965', flag: '🇰🇼' },
  { code: 'OM', name: 'Oman', nameBn: 'ওমান', dialCode: '+968', flag: '🇴🇲' },
  { code: 'BH', name: 'Bahrain', nameBn: 'বাহরাইন', dialCode: '+973', flag: '🇧🇭' },
  { code: 'IN', name: 'India', nameBn: 'ভারত', dialCode: '+91', flag: '🇮🇳' },
  { code: 'PK', name: 'Pakistan', nameBn: 'পাকিস্তান', dialCode: '+92', flag: '🇵🇰' },
  { code: 'MY', name: 'Malaysia', nameBn: 'মালয়েশিয়া', dialCode: '+60', flag: '🇲🇾' },
  { code: 'SG', name: 'Singapore', nameBn: 'সিঙ্গাপুর', dialCode: '+65', flag: '🇸🇬' },
  { code: 'GB', name: 'United Kingdom', nameBn: 'যুক্তরাজ্য', dialCode: '+44', flag: '🇬🇧' },
  { code: 'US', name: 'United States', nameBn: 'যুক্তরাষ্ট্র', dialCode: '+1', flag: '🇺🇸' },
  { code: 'CA', name: 'Canada', nameBn: 'কানাডা', dialCode: '+1', flag: '🇨🇦' },
  { code: 'IT', name: 'Italy', nameBn: 'ইতালি', dialCode: '+39', flag: '🇮🇹' },
  { code: 'DE', name: 'Germany', nameBn: 'জার্মানি', dialCode: '+49', flag: '🇩🇪' },
  { code: 'FR', name: 'France', nameBn: 'ফ্রান্স', dialCode: '+33', flag: '🇫🇷' },
  { code: 'TR', name: 'Turkey', nameBn: 'তুরস্ক', dialCode: '+90', flag: '🇹🇷' },
  { code: 'EG', name: 'Egypt', nameBn: 'মিশর', dialCode: '+20', flag: '🇪🇬' },
  { code: 'AU', name: 'Australia', nameBn: 'অস্ট্রেলিয়া', dialCode: '+61', flag: '🇦🇺' },
  { code: 'JP', name: 'Japan', nameBn: 'জাপান', dialCode: '+81', flag: '🇯🇵' },
];

export const DEFAULT_COUNTRY: CountryOption = COUNTRIES[0]; // Saudi Arabia (+966) matching attached screenshot
