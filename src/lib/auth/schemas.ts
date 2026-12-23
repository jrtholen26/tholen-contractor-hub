import { z } from "zod";

import { BUSINESS_TYPES } from "@/lib/data/business-types";

const email = z.string().trim().min(1, "Enter your email address.").email("Enter a valid email address.").max(255);
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use 72 characters or fewer.");

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password."),
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(1, "Enter your full name.").max(200, "Use 200 characters or fewer."),
    email,
    password: newPassword,
    confirmPassword: z.string().min(1, "Enter your password again."),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords don't match.",
  });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password: newPassword, confirmPassword: z.string().min(1, "Enter your password again.") })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords don't match.",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    password: newPassword,
    confirmPassword: z.string().min(1, "Enter your new password again."),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords don't match.",
  })
  .refine((value) => value.password !== value.currentPassword, {
    path: ["password"],
    message: "Choose a password that is different from your current one.",
  });

const optionalText = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer.`);

export const onboardingSchema = z.object({
  name: z.string().trim().min(1, "Enter your business name.").max(120, "Use 120 characters or fewer."),
  businessType: z.enum(BUSINESS_TYPES, { message: "Choose a business type." }),
  email: z.union([z.literal(""), email]),
  phone: optionalText(40),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(120),
  state: optionalText(120),
  postalCode: optionalText(20),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

/** First message per field, for showing beside inputs. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    result[key] ??= issue.message;
  }
  return result;
}
