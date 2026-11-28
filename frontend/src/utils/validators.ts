/**
 * Validate Indian phone number
 * Accepts: 10 digit Indian mobile number (optionally with +91 or leading 0)
 */
export function validatePhone(phone: string): {
  valid: boolean;
  message?: string;
} {
  const cleaned = phone.replace(/[\s\-\(\)\+]/g, "");

  if (!cleaned) {
    return { valid: false, message: "Mobile number is required" };
  }

  // Handle +91 or leading 0
  let tenDigit = cleaned;
  if (tenDigit.startsWith("91") && tenDigit.length === 12) {
    tenDigit = tenDigit.slice(2);
  } else if (tenDigit.startsWith("0") && tenDigit.length === 11) {
    tenDigit = tenDigit.slice(1);
  }

  if (tenDigit.length > 10) {
    return {
      valid: false,
      message: "Mobile number cannot exceed 10 digits",
    };
  }

  if (tenDigit.length < 10) {
    return {
      valid: false,
      message: `Please enter a complete 10-digit mobile number (${tenDigit.length}/10)`,
    };
  }

  if (!/^[6-9]/.test(tenDigit)) {
    return {
      valid: false,
      message: "Mobile number must start with 6, 7, 8, or 9",
    };
  }

  if (!/^\d{10}$/.test(tenDigit)) {
    return {
      valid: false,
      message: "Mobile number must contain digits only",
    };
  }

  return { valid: true };
}

/**
 * Validate customer name
 */
export function validateName(name: string): {
  valid: boolean;
  message?: string;
} {
  const trimmed = name.trim();

  if (!trimmed) {
    return { valid: false, message: "Name is required" };
  }

  if (trimmed.length < 2) {
    return { valid: false, message: "Name must be at least 2 characters" };
  }

  if (trimmed.length > 60) {
    return { valid: false, message: "Name must not exceed 60 characters" };
  }

  const validName = /^[a-zA-Z\s\.\-\']+$/;
  if (!validName.test(trimmed)) {
    return { valid: false, message: "Name can only contain letters and spaces" };
  }

  return { valid: true };
}

/**
 * Validate email address
 */
export function validateEmail(email: string): {
  valid: boolean;
  message?: string;
} {
  const trimmed = email.trim();

  if (!trimmed) {
    return { valid: false, message: "Email is required" };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, message: "Enter a valid email address" };
  }

  if (trimmed.length > 100) {
    return { valid: false, message: "Email must not exceed 100 characters" };
  }

  return { valid: true };
}

/**
 * Validate password strength
 */
export function validatePassword(password: string): {
  valid: boolean;
  message?: string;
  strength: "weak" | "medium" | "strong";
} {
  if (!password) {
    return { valid: false, message: "Password is required", strength: "weak" };
  }

  if (password.length < 6) {
    return {
      valid: false,
      message: "Password must be at least 6 characters",
      strength: "weak",
    };
  }

  const hasUpperCase = /[A-Z]/.test(password);
  const hasLowerCase = /[a-z]/.test(password);
  const hasNumbers = /\d/.test(password);
  const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password);

  const score = [hasUpperCase, hasLowerCase, hasNumbers, hasSpecialChar].filter(
    Boolean
  ).length;

  if (score <= 2) {
    return { valid: true, strength: "weak" };
  }
  if (score === 3) {
    return { valid: true, strength: "medium" };
  }
  return { valid: true, strength: "strong" };
}

/**
 * Validate cart is not empty and all items have valid quantities
 */
export function validateCart(
  items: { quantity: number; unit_price: number; item_name: string }[]
): { valid: boolean; message?: string } {
  if (!items || items.length === 0) {
    return { valid: false, message: "Cart is empty. Please add items first." };
  }

  for (const item of items) {
    const qty = Number(item.quantity);
    if (!qty || qty <= 0) {
      return {
        valid: false,
        message: `Invalid quantity for ${item.item_name || "item"}`,
      };
    }

    if (qty > 50) {
      return {
        valid: false,
        message: `Quantity for ${item.item_name || "item"} cannot exceed 50`,
      };
    }

    const price = Number(item.unit_price);
    if (Number.isNaN(price) || price < 0) {
      return {
        valid: false,
        message: `Invalid price for ${item.item_name || "item"}`,
      };
    }
  }

  return { valid: true };
}

/**
 * Validate payment amount
 */
export function validatePaymentAmount(
  amount: number,
  expectedTotal: number
): { valid: boolean; message?: string } {
  if (!amount || amount <= 0) {
    return { valid: false, message: "Payment amount is required" };
  }

  if (amount < expectedTotal) {
    return {
      valid: false,
      message: `Amount must be at least ₹${expectedTotal.toFixed(2)}`,
    };
  }

  return { valid: true };
}

/**
 * Validate table code format
 */
export function validateTableCode(code: string): {
  valid: boolean;
  message?: string;
} {
  if (!code) {
    return { valid: false, message: "Table code is required" };
  }

  const tableCodeRegex = /^[A-Z0-9\-]{2,10}$/;
  if (!tableCodeRegex.test(code.toUpperCase())) {
    return {
      valid: false,
      message: "Table code must be 2-10 alphanumeric characters",
    };
  }

  return { valid: true };
}

/**
 * Validate rejection reason is not empty
 */
export function validateRejectionReason(reason: string): {
  valid: boolean;
  message?: string;
} {
  const trimmed = reason.trim();

  if (!trimmed) {
    return { valid: false, message: "Rejection reason is required" };
  }

  if (trimmed.length < 5) {
    return {
      valid: false,
      message: "Rejection reason must be at least 5 characters",
    };
  }

  if (trimmed.length > 500) {
    return {
      valid: false,
      message: "Rejection reason must not exceed 500 characters",
    };
  }

  return { valid: true };
}

/**
 * Validate search query
 */
export function validateSearchQuery(query: string): {
  valid: boolean;
  sanitized: string;
} {
  const sanitized = query.replace(/[<>{}\\]/g, "").trim();
  return {
    valid: sanitized.length >= 1,
    sanitized,
  };
}

/**
 * Validate date range for reports
 */
export function validateDateRange(
  startDate: string,
  endDate: string
): { valid: boolean; message?: string } {
  if (!startDate || !endDate) {
    return { valid: false, message: "Both start and end dates are required" };
  }

  const start = new Date(startDate);
  const end = new Date(endDate);

  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return { valid: false, message: "Invalid date format" };
  }

  if (start > end) {
    return {
      valid: false,
      message: "Start date must be before or equal to end date",
    };
  }

  const maxRangeDays = 90;
  const diffDays =
    (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays > maxRangeDays) {
    return {
      valid: false,
      message: `Date range cannot exceed ${maxRangeDays} days`,
    };
  }

  return { valid: true };
}

/**
 * Sanitize a string for safe display
 */
export function sanitizeString(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

/**
 * Check if a string is a valid UUID
 */
export function isValidUUID(uuid: string): boolean {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

/**
 * Normalize phone number to 10 digits
 */
export function normalizePhone(phone: string): string {
  let cleaned = phone.replace(/[\s\-\(\)\+]/g, "");
  if (cleaned.startsWith("91") && cleaned.length === 12) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith("0") && cleaned.length === 11) {
    cleaned = cleaned.slice(1);
  }
  return cleaned.slice(0, 10);
}