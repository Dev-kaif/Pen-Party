import bcrypt from "bcrypt";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// Bcrypt, so that passwords from before Better Auth keep working.
export const hashPassword = (password: string) => bcrypt.hash(password, 12);
export const isPassword = (hash: string, password: string) =>
  bcrypt.compare(password, hash);
