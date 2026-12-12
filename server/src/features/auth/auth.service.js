import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { createUser, findUserByEmail, findUserById } from './auth.repository.js';

const BCRYPT_ROUNDS = 10;
const TOKEN_EXPIRY = '7d';

function signAuthToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, process.env.JWT_SECRET, {
    expiresIn: TOKEN_EXPIRY,
  });
}

function validateRegistrationInput({ name, email, password }) {
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    throw new AppError('Name must be at least 2 characters', 400, 'VALIDATION_ERROR');
  }
  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new AppError('Valid email is required', 400, 'VALIDATION_ERROR');
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400, 'VALIDATION_ERROR');
  }
}

export async function register({ name, email, password }, db = pool) {
  validateRegistrationInput({ name, email, password });

  const trimmedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    const user = await createUser(
      { name: trimmedName, email: normalizedEmail, passwordHash },
      db
    );
    const token = signAuthToken(user);
    return { user, token };
  } catch (err) {
    if (err.code === '23505') {
      throw new AppError('Email is already registered', 409, 'EMAIL_EXISTS');
    }
    throw err;
  }
}

export async function login({ email, password }, db = pool) {
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    throw new AppError('Email and password are required', 400, 'VALIDATION_ERROR');
  }

  const record = await findUserByEmail(email.trim(), db);
  if (!record) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const passwordMatches = await bcrypt.compare(password, record.password_hash);
  if (!passwordMatches) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const user = {
    id: record.id,
    name: record.name,
    email: record.email,
    created_at: record.created_at,
  };
  const token = signAuthToken(user);
  return { user, token };
}

export async function getCurrentUser(userId, db = pool) {
  const user = await findUserById(userId, db);
  if (!user) {
    throw new AppError('Session user not found', 401, 'UNAUTHORIZED');
  }
  return user;
}
