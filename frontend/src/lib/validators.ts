/** Client-side input validators aligned with Kosa backend security rules. */

const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,24}$/;
const INDIA_PHONE_RE = /^(?:\d{3,5}|(?:\+91[\s\-]?)?[6-9]\d{9}|0\d{2,4}[\s\-]?\d{6,8})$/;

export function validateEmailClient(email: string): string | null {
  const clean = email.trim().toLowerCase();
  if (!EMAIL_RE.test(clean)) {
    return "Enter a valid email address (e.g. name@domain.in).";
  }
  return null;
}

export function validatePasswordClient(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must contain at least one letter and one number.";
  }
  return null;
}

export function validateOtp6Client(code: string): string | null {
  if (!/^\d{6}$/.test(code.trim())) {
    return "Enter the exact 6-digit verification code from your email.";
  }
  return null;
}

export function validatePin4Client(pin: string): string | null {
  if (!/^\d{4}$/.test(pin.trim())) {
    return "Choose a 4-digit delivery verification Gate PIN (numbers only).";
  }
  return null;
}

export function validateIndiaPhoneClient(phone: string): string | null {
  if (!INDIA_PHONE_RE.test(phone.trim())) {
    return "Enter a valid Indian phone number (10 digits starting 6-9) or helpline shortcode (e.g. 112, 14461).";
  }
  return null;
}
