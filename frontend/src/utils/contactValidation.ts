// src/utils/contactValidation.ts

export interface CountryPhoneRule {
  iso: string;
  name: string;
  dialCode: string; // e.g. "+91"
  minDigits: number;
  maxDigits: number;
  placeholder: string;
}

/**
 * International country dial codes with accurate national number lengths (E.164).
 * India (+91) is listed first as default, followed by major global countries.
 */
export const COUNTRY_PHONE_RULES: CountryPhoneRule[] = [
  { iso: "IN", name: "India", dialCode: "+91", minDigits: 10, maxDigits: 10, placeholder: "9876543210" },
  { iso: "US", name: "United States", dialCode: "+1", minDigits: 10, maxDigits: 10, placeholder: "2015550123" },
  { iso: "GB", name: "United Kingdom", dialCode: "+44", minDigits: 10, maxDigits: 10, placeholder: "7911123456" },
  { iso: "AE", name: "United Arab Emirates", dialCode: "+971", minDigits: 9, maxDigits: 9, placeholder: "501234567" },
  { iso: "SA", name: "Saudi Arabia", dialCode: "+966", minDigits: 9, maxDigits: 9, placeholder: "501234567" },
  { iso: "CA", name: "Canada", dialCode: "+1", minDigits: 10, maxDigits: 10, placeholder: "4165550199" },
  { iso: "AU", name: "Australia", dialCode: "+61", minDigits: 9, maxDigits: 9, placeholder: "412345678" },
  { iso: "SG", name: "Singapore", dialCode: "+65", minDigits: 8, maxDigits: 8, placeholder: "81234567" },
  { iso: "QA", name: "Qatar", dialCode: "+974", minDigits: 8, maxDigits: 8, placeholder: "50123456" },
  { iso: "KW", name: "Kuwait", dialCode: "+965", minDigits: 8, maxDigits: 8, placeholder: "50123456" },
  { iso: "OM", name: "Oman", dialCode: "+968", minDigits: 8, maxDigits: 8, placeholder: "92123456" },
  { iso: "BH", name: "Bahrain", dialCode: "+973", minDigits: 8, maxDigits: 8, placeholder: "36123456" },
  { iso: "NP", name: "Nepal", dialCode: "+977", minDigits: 10, maxDigits: 10, placeholder: "9841234567" },
  { iso: "BD", name: "Bangladesh", dialCode: "+880", minDigits: 10, maxDigits: 10, placeholder: "1712345678" },
  { iso: "LK", name: "Sri Lanka", dialCode: "+94", minDigits: 9, maxDigits: 9, placeholder: "712345678" },
  { iso: "PK", name: "Pakistan", dialCode: "+92", minDigits: 10, maxDigits: 10, placeholder: "3001234567" },
  { iso: "MY", name: "Malaysia", dialCode: "+60", minDigits: 9, maxDigits: 10, placeholder: "123456789" },
  { iso: "ID", name: "Indonesia", dialCode: "+62", minDigits: 9, maxDigits: 12, placeholder: "81234567890" },
  { iso: "TH", name: "Thailand", dialCode: "+66", minDigits: 9, maxDigits: 9, placeholder: "812345678" },
  { iso: "PH", name: "Philippines", dialCode: "+63", minDigits: 10, maxDigits: 10, placeholder: "9171234567" },
  { iso: "VN", name: "Vietnam", dialCode: "+84", minDigits: 9, maxDigits: 10, placeholder: "912345678" },
  { iso: "JP", name: "Japan", dialCode: "+81", minDigits: 10, maxDigits: 10, placeholder: "9012345678" },
  { iso: "KR", name: "South Korea", dialCode: "+82", minDigits: 9, maxDigits: 10, placeholder: "1012345678" },
  { iso: "CN", name: "China", dialCode: "+86", minDigits: 11, maxDigits: 11, placeholder: "13800138000" },
  { iso: "HK", name: "Hong Kong", dialCode: "+852", minDigits: 8, maxDigits: 8, placeholder: "51234567" },
  { iso: "TW", name: "Taiwan", dialCode: "+886", minDigits: 9, maxDigits: 9, placeholder: "912345678" },
  { iso: "NZ", name: "New Zealand", dialCode: "+64", minDigits: 8, maxDigits: 10, placeholder: "211234567" },
  { iso: "DE", name: "Germany", dialCode: "+49", minDigits: 10, maxDigits: 11, placeholder: "15123456789" },
  { iso: "FR", name: "France", dialCode: "+33", minDigits: 9, maxDigits: 9, placeholder: "612345678" },
  { iso: "IT", name: "Italy", dialCode: "+39", minDigits: 9, maxDigits: 10, placeholder: "3123456789" },
  { iso: "ES", name: "Spain", dialCode: "+34", minDigits: 9, maxDigits: 9, placeholder: "612345678" },
  { iso: "NL", name: "Netherlands", dialCode: "+31", minDigits: 9, maxDigits: 9, placeholder: "612345678" },
  { iso: "CH", name: "Switzerland", dialCode: "+41", minDigits: 9, maxDigits: 9, placeholder: "781234567" },
  { iso: "BE", name: "Belgium", dialCode: "+32", minDigits: 9, maxDigits: 9, placeholder: "470123456" },
  { iso: "AT", name: "Austria", dialCode: "+43", minDigits: 10, maxDigits: 11, placeholder: "6641234567" },
  { iso: "SE", name: "Sweden", dialCode: "+46", minDigits: 9, maxDigits: 9, placeholder: "701234567" },
  { iso: "NO", name: "Norway", dialCode: "+47", minDigits: 8, maxDigits: 8, placeholder: "41234567" },
  { iso: "DK", name: "Denmark", dialCode: "+45", minDigits: 8, maxDigits: 8, placeholder: "20123456" },
  { iso: "FI", name: "Finland", dialCode: "+358", minDigits: 9, maxDigits: 10, placeholder: "412345678" },
  { iso: "IE", name: "Ireland", dialCode: "+353", minDigits: 9, maxDigits: 9, placeholder: "851234567" },
  { iso: "PT", name: "Portugal", dialCode: "+351", minDigits: 9, maxDigits: 9, placeholder: "912345678" },
  { iso: "PL", name: "Poland", dialCode: "+48", minDigits: 9, maxDigits: 9, placeholder: "512345678" },
  { iso: "GR", name: "Greece", dialCode: "+30", minDigits: 10, maxDigits: 10, placeholder: "6912345678" },
  { iso: "TR", name: "Turkey", dialCode: "+90", minDigits: 10, maxDigits: 10, placeholder: "5012345678" },
  { iso: "RU", name: "Russia", dialCode: "+7", minDigits: 10, maxDigits: 10, placeholder: "9123456789" },
  { iso: "IL", name: "Israel", dialCode: "+972", minDigits: 9, maxDigits: 9, placeholder: "501234567" },
  { iso: "JO", name: "Jordan", dialCode: "+962", minDigits: 9, maxDigits: 9, placeholder: "791234567" },
  { iso: "EG", name: "Egypt", dialCode: "+20", minDigits: 10, maxDigits: 10, placeholder: "1001234567" },
  { iso: "ZA", name: "South Africa", dialCode: "+27", minDigits: 9, maxDigits: 9, placeholder: "711234567" },
  { iso: "NG", name: "Nigeria", dialCode: "+234", minDigits: 10, maxDigits: 10, placeholder: "8021234567" },
  { iso: "KE", name: "Kenya", dialCode: "+254", minDigits: 9, maxDigits: 9, placeholder: "712123456" },
  { iso: "BR", name: "Brazil", dialCode: "+55", minDigits: 10, maxDigits: 11, placeholder: "11987654321" },
  { iso: "MX", name: "Mexico", dialCode: "+52", minDigits: 10, maxDigits: 10, placeholder: "5512345678" },
  { iso: "AR", name: "Argentina", dialCode: "+54", minDigits: 10, maxDigits: 10, placeholder: "9112345678" },
  { iso: "CO", name: "Colombia", dialCode: "+57", minDigits: 10, maxDigits: 10, placeholder: "3211234567" },
  { iso: "CL", name: "Chile", dialCode: "+56", minDigits: 9, maxDigits: 9, placeholder: "912345678" },
  { iso: "PE", name: "Peru", dialCode: "+51", minDigits: 9, maxDigits: 9, placeholder: "912345678" },
  { iso: "BT", name: "Bhutan", dialCode: "+975", minDigits: 8, maxDigits: 8, placeholder: "17123456" },
  { iso: "MV", name: "Maldives", dialCode: "+960", minDigits: 7, maxDigits: 7, placeholder: "7712345" },
  { iso: "MM", name: "Myanmar", dialCode: "+95", minDigits: 8, maxDigits: 10, placeholder: "921234567" },
  { iso: "AF", name: "Afghanistan", dialCode: "+93", minDigits: 9, maxDigits: 9, placeholder: "701234567" },
  { iso: "IR", name: "Iran", dialCode: "+98", minDigits: 10, maxDigits: 10, placeholder: "9123456789" },
  { iso: "IQ", name: "Iraq", dialCode: "+964", minDigits: 10, maxDigits: 10, placeholder: "7912345678" },
];

export const DEFAULT_COUNTRY = COUNTRY_PHONE_RULES[0]; // India (+91)

// Sorted by longest dial code first so "+971" matches before "+9" or "+1"
const RULES_BY_LONGEST_DIAL = [...COUNTRY_PHONE_RULES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length
);

export function findCountryByIso(iso: string): CountryPhoneRule {
  return (
    COUNTRY_PHONE_RULES.find((c) => c.iso.toUpperCase() === iso.toUpperCase()) ||
    DEFAULT_COUNTRY
  );
}

/**
 * Parse a stored phone string (e.g. "+91 9876543210", "+971501234567", or "9876543210")
 * into its matched country rule and national digits.
 */
export function parsePhoneValue(raw: string): {
  country: CountryPhoneRule;
  nationalNumber: string;
} {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return { country: DEFAULT_COUNTRY, nationalNumber: "" };
  }

  if (trimmed.startsWith("+")) {
    const compact = "+" + trimmed.slice(1).replace(/\D/g, "");
    for (const rule of RULES_BY_LONGEST_DIAL) {
      if (compact.startsWith(rule.dialCode)) {
        return {
          country: rule,
          nationalNumber: compact.slice(rule.dialCode.length),
        };
      }
    }
  }

  const digits = trimmed.replace(/\D/g, "");
  return { country: DEFAULT_COUNTRY, nationalNumber: digits };
}

/**
 * Format country dial code + national number for storage: "+91 9876543210"
 */
export function formatPhoneForStorage(
  country: CountryPhoneRule,
  nationalNumber: string
): string {
  const digits = nationalNumber.replace(/\D/g, "");
  if (!digits) return "";
  return `${country.dialCode} ${digits}`;
}

/**
 * Validate a stored/formatted phone value against its country's digit size.
 * Returns an error string or null if valid.
 */
export function validatePhoneValue(
  raw: string,
  required = true
): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return required ? "Phone number is required." : null;
  }

  const { country, nationalNumber } = parsePhoneValue(trimmed);
  const len = nationalNumber.length;

  if (len === 0) {
    return required ? "Phone number is required." : null;
  }

  if (country.minDigits === country.maxDigits) {
    if (len !== country.maxDigits) {
      return `${country.name} (${country.dialCode}) requires exactly ${country.maxDigits} digits (currently ${len}).`;
    }
  } else if (len < country.minDigits || len > country.maxDigits) {
    return `${country.name} (${country.dialCode}) requires ${country.minDigits} to ${country.maxDigits} digits (currently ${len}).`;
  }

  return null;
}

const STRICT_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

/**
 * Validate an email address strictly (domain + TLD >= 2 chars, no consecutive dots).
 * Returns an error message or null if valid.
 */
export function validateEmailValue(
  raw: string,
  required = false
): string | null {
  const email = (raw || "").trim();
  if (!email) {
    return required ? "Email address is required." : null;
  }
  if (email.includes("..") || !STRICT_EMAIL_REGEX.test(email)) {
    return "Enter a valid email address (e.g. owner@domain.com).";
  }
  const tld = email.split(".").pop() || "";
  if (tld.length < 2) {
    return "Email domain extension must be at least 2 characters.";
  }
  return null;
}
