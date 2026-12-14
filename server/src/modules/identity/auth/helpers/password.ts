import bcrypt from 'bcryptjs'

const BCRYPT_SALT_ROUNDS = 10
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('dummy-password', BCRYPT_SALT_ROUNDS)

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS)
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash)
}

export function verifyDummyPassword(password: string): Promise<boolean> {
  return bcrypt.compare(password, DUMMY_PASSWORD_HASH)
}
