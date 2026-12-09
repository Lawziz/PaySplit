export function normalizeCountryCode(value: string): string {
  const country = value.trim();
  if (/^nigeria$/i.test(country)) return "NG";
  const code = country.toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw new Error("Choose a valid country.");
  return code;
}

export function normalizeProfilePhone(countryValue: string, phoneValue: string): string {
  const country = normalizeCountryCode(countryValue);
  const phone = phoneValue.trim();
  if (!phone) throw new Error("Enter a phone number.");

  if (country === "NG") {
    let digits = phone.replace(/\D/g, "");
    if (digits.startsWith("234")) digits = digits.slice(3);
    if (digits.startsWith("0")) digits = digits.slice(1);
    if (!/^[789]\d{9}$/.test(digits)) {
      throw new Error("Enter a valid Nigerian mobile number, such as 706 892 4815.");
    }
    return `+234${digits}`;
  }

  const compact = phone.replace(/[\s().-]/g, "");
  if (compact.length < 7 || compact.length > 24) throw new Error("Enter a valid phone number.");
  return compact;
}
