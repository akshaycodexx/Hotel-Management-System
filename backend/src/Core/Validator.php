<?php

declare(strict_types=1);

namespace App\Core;

/**
 * Lightweight input validator with fluent API
 */
class Validator
{
    private array $data;
    private array $errors = [];
    private array $rules = [];

    public function __construct(array $data)
    {
        $this->data = $data;
    }

    /**
     * Static factory
     */
    public static function make(array $data, array $rules): self
    {
        $validator = new self($data);
        $validator->rules = $rules;
        $validator->validate();
        return $validator;
    }

    /**
     * Run validation
     */
    public function validate(): self
    {
        foreach ($this->rules as $field => $ruleString) {
            $rules = is_string($ruleString) ? explode('|', $ruleString) : $ruleString;
            $value = $this->getValue($field);

            foreach ($rules as $rule) {
                [$name, $parameter] = $this->parseRule($rule);
                $this->applyRule($field, $value, $name, $parameter);
            }
        }

        return $this;
    }

    /**
     * Get value from nested data using dot notation
     */
    private function getValue(string $field): mixed
    {
        if (!str_contains($field, '.')) {
            return $this->data[$field] ?? null;
        }

        $keys = explode('.', $field);
        $value = $this->data;

        foreach ($keys as $key) {
            if (!is_array($value) || !array_key_exists($key, $value)) {
                return null;
            }
            $value = $value[$key];
        }

        return $value;
    }

    /**
     * Parse rule string like "min:5"
     */
    private function parseRule(string $rule): array
    {
        if (!str_contains($rule, ':')) {
            return [$rule, null];
        }
        [$name, $param] = explode(':', $rule, 2);
        return [trim($name), trim($param)];
    }

    /**
     * Apply a validation rule
     */
    private function applyRule(string $field, mixed $value, string $rule, ?string $param): void
    {
        // Skip most rules if value is null and field is not required
        if ($value === null && $rule !== 'required' && !$this->isRequired($field)) {
            return;
        }

        match ($rule) {
            'required'      => $this->validateRequired($field, $value),
            'string'        => $this->validateString($field, $value),
            'integer', 'int' => $this->validateInteger($field, $value),
            'numeric'       => $this->validateNumeric($field, $value),
            'boolean', 'bool' => $this->validateBoolean($field, $value),
            'array'         => $this->validateArray($field, $value),
            'email'         => $this->validateEmail($field, $value),
            'phone'         => $this->validatePhone($field, $value),
            'uuid'          => $this->validateUuid($field, $value),
            'date'          => $this->validateDate($field, $value),
            'url'           => $this->validateUrl($field, $value),
            'min'           => $this->validateMin($field, $value, (int)$param),
            'max'           => $this->validateMax($field, $value, (int)$param),
            'in'            => $this->validateIn($field, $value, explode(',', $param ?? '')),
            'regex'         => $this->validateRegex($field, $value, $param ?? ''),
            'json'          => $this->validateJson($field, $value),
            default         => null,
        };
    }

    private function isRequired(string $field): bool
    {
        $rules = $this->rules[$field] ?? '';
        $rulesList = is_string($rules) ? explode('|', $rules) : $rules;
        return in_array('required', $rulesList, true);
    }

    // ─── Rule Implementations ───────────────────────────────────

    private function validateRequired(string $field, mixed $value): void
    {
        if ($value === null || $value === '' || (is_array($value) && empty($value))) {
            $this->addError($field, "The {$field} field is required.");
        }
    }

    private function validateString(string $field, mixed $value): void
    {
        if (!is_string($value)) {
            $this->addError($field, "The {$field} must be a string.");
        }
    }

    private function validateInteger(string $field, mixed $value): void
    {
        if (!is_int($value) && !ctype_digit((string)$value)) {
            $this->addError($field, "The {$field} must be an integer.");
        }
    }

    private function validateNumeric(string $field, mixed $value): void
    {
        if (!is_numeric($value)) {
            $this->addError($field, "The {$field} must be numeric.");
        }
    }

    private function validateBoolean(string $field, mixed $value): void
    {
        if (!in_array($value, [true, false, 0, 1, '0', '1', 'true', 'false'], true)) {
            $this->addError($field, "The {$field} must be a boolean.");
        }
    }

    private function validateArray(string $field, mixed $value): void
    {
        if (!is_array($value)) {
            $this->addError($field, "The {$field} must be an array.");
        }
    }

    private function validateEmail(string $field, mixed $value): void
    {
        if (!is_string($value) || !filter_var($value, FILTER_VALIDATE_EMAIL)) {
            $this->addError($field, "The {$field} must be a valid email address.");
        }
    }

    private function validatePhone(string $field, mixed $value): void
    {
        if (!is_string($value)) {
            $this->addError($field, "The {$field} must be a valid phone.");
            return;
        }
        $cleaned = preg_replace('/[\s\-\(\)\+]/', '', $value);
        if (!preg_match('/^(91|0)?[6-9]\d{9}$/', $cleaned)) {
            $this->addError($field, "The {$field} must be a valid 10-digit Indian mobile.");
        }
    }

    private function validateUuid(string $field, mixed $value): void
    {
        if (!is_valid_uuid((string)$value)) {
            $this->addError($field, "The {$field} must be a valid UUID.");
        }
    }

    private function validateDate(string $field, mixed $value): void
    {
        if (!is_string($value) || !strtotime($value)) {
            $this->addError($field, "The {$field} must be a valid date.");
        }
    }

    private function validateUrl(string $field, mixed $value): void
    {
        if (!filter_var($value, FILTER_VALIDATE_URL)) {
            $this->addError($field, "The {$field} must be a valid URL.");
        }
    }

    private function validateMin(string $field, mixed $value, int $min): void
    {
        if (is_string($value)) {
            // Length check for strings
            if (mb_strlen($value) < $min) {
                $this->addError(
                    $field,
                    "The {$field} must be at least {$min} characters."
                );
            }
        } elseif (is_numeric($value)) {
            // Value check for numbers
            if ((float) $value < $min) {
                $this->addError(
                    $field,
                    "The {$field} must be at least {$min}."
                );
            }
        } elseif (is_array($value)) {
            // Count check for arrays
            if (count($value) < $min) {
                $this->addError(
                    $field,
                    "The {$field} must contain at least {$min} items."
                );
            }
        }
    }

    private function validateMax(string $field, mixed $value, int $max): void
    {
        if (is_string($value)) {
            // Length check for strings
            if (mb_strlen($value) > $max) {
                $this->addError(
                    $field,
                    "The {$field} must not exceed {$max} characters."
                );
            }
        } elseif (is_numeric($value)) {
            // Value check for numbers
            if ((float) $value > $max) {
                $this->addError(
                    $field,
                    "The {$field} must not exceed {$max}."
                );
            }
        } elseif (is_array($value)) {
            // Count check for arrays
            if (count($value) > $max) {
                $this->addError(
                    $field,
                    "The {$field} must not contain more than {$max} items."
                );
            }
        }
    }

    private function validateIn(string $field, mixed $value, array $options): void
    {
        if (!in_array((string)$value, $options, true)) {
            $this->addError($field, "The {$field} must be one of: " . implode(', ', $options));
        }
    }

    private function validateRegex(string $field, mixed $value, string $pattern): void
    {
        if (!preg_match($pattern, (string)$value)) {
            $this->addError($field, "The {$field} format is invalid.");
        }
    }

    private function validateJson(string $field, mixed $value): void
    {
        if (!is_string($value)) {
            $this->addError($field, "The {$field} must be a JSON string.");
            return;
        }
        json_decode($value);
        if (json_last_error() !== JSON_ERROR_NONE) {
            $this->addError($field, "The {$field} must be valid JSON.");
        }
    }

    private function getSize(mixed $value): int|float
    {
        if (is_numeric($value)) return (float)$value;
        if (is_string($value)) return mb_strlen($value);
        if (is_array($value))  return count($value);
        return 0;
    }

    private function addError(string $field, string $message): void
    {
        $this->errors[$field][] = $message;
    }

    // ─── Result Methods ─────────────────────────────────────────

    public function passes(): bool
    {
        return empty($this->errors);
    }

    public function fails(): bool
    {
        return !$this->passes();
    }

    public function errors(): array
    {
        return $this->errors;
    }

    public function firstError(): ?string
    {
        foreach ($this->errors as $fieldErrors) {
            return $fieldErrors[0] ?? null;
        }
        return null;
    }

    /**
     * Get validated data, or send error response if validation fails
     */
    public function validated(): array
    {
        if ($this->fails()) {
            Response::validationError($this->errors);
        }
        return array_intersect_key($this->data, $this->rules);
    }
}