import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  createUser,
  findUserAuthById,
  findUserByEmail,
  findUserByGoogleSub,
  findUserById,
  linkGoogleSub,
  updateUserNameAndGroupMembers,
  updateUserPasswordHash,
} from './auth.repository.js';

function toPublicUser(record) {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    hasPassword: Boolean(record.password_hash ?? record.hasPassword),
    hasGoogle: Boolean(record.google_sub ?? record.hasGoogle),
    created_at: record.created_at,
  };
}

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

function getFirebaseAuth() {
  if (getApps().length === 0) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    if (!projectId) {
      throw new AppError(
        'Firebase Auth is not configured on the server',
        500,
        'FIREBASE_NOT_CONFIGURED'
      );
    }

    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

    if (clientEmail && privateKey) {
      initializeApp({
        credential: cert({ projectId, clientEmail, privateKey }),
        projectId,
      });
    } else {
      initializeApp({ projectId });
    }
  }
  return getAuth();
}

export async function defaultVerifyGoogleIdToken(idToken) {
  let decoded;
  try {
    decoded = await getFirebaseAuth().verifyIdToken(idToken);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Invalid Firebase ID token', 401, 'INVALID_GOOGLE_TOKEN');
  }

  if (!decoded || !decoded.uid || !decoded.email || decoded.email_verified !== true) {
    throw new AppError('Google account email is not verified', 401, 'INVALID_GOOGLE_TOKEN');
  }

  return {
    sub: decoded.uid,
    email: decoded.email.trim().toLowerCase(),
    name: (decoded.name || decoded.email.split('@')[0]).trim(),
  };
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

  if (!record.password_hash) {
    throw new AppError('This account uses Sign in with Google', 401, 'INVALID_CREDENTIALS');
  }

  const passwordMatches = await bcrypt.compare(password, record.password_hash);
  if (!passwordMatches) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const user = toPublicUser(record);
  const token = signAuthToken(user);
  return { user, token };
}

export async function loginWithGoogle(
  { idToken, password, mode = 'register' },
  db = pool,
  verifyIdToken = defaultVerifyGoogleIdToken
) {
  if (!idToken || typeof idToken !== 'string') {
    throw new AppError('Google ID token is required', 400, 'VALIDATION_ERROR');
  }

  const verifier = verifyIdToken || defaultVerifyGoogleIdToken;
  let googleUser;
  try {
    googleUser = await verifier(idToken);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Invalid Google ID token', 401, 'INVALID_GOOGLE_TOKEN');
  }

  if (!googleUser?.sub || !googleUser?.email) {
    throw new AppError('Invalid Google ID token payload', 401, 'INVALID_GOOGLE_TOKEN');
  }

  const normalizedEmail = googleUser.email.trim().toLowerCase();

  // 1. Existing user matched by immutable Google subject ID
  const existingBySub = await findUserByGoogleSub(googleUser.sub, db);
  if (existingBySub) {
    const user = toPublicUser(existingBySub);
    return { user, token: signAuthToken(user), created: false };
  }

  // 2. Existing password account with the same email -> require password before linking
  const existingByEmail = await findUserByEmail(normalizedEmail, db);
  if (existingByEmail) {
    if (!password || typeof password !== 'string') {
      throw new AppError(
        'An account with this email already exists. Enter your password to link Google sign-in.',
        409,
        'LINK_ACCOUNT_PASSWORD_REQUIRED'
      );
    }

    if (!existingByEmail.password_hash) {
      throw new AppError('Account is already linked to another Google ID', 409, 'EMAIL_EXISTS');
    }

    const passwordMatches = await bcrypt.compare(password, existingByEmail.password_hash);
    if (!passwordMatches) {
      throw new AppError('Incorrect password for linking account', 401, 'INVALID_CREDENTIALS');
    }

    const linkedUser = await linkGoogleSub(
      { userId: existingByEmail.id, googleSub: googleUser.sub },
      db
    );
    return { user: linkedUser, token: signAuthToken(linkedUser), created: false };
  }

  // 3. Brand new Google user
  if (mode === 'login') {
    throw new AppError(
      'No account found for this Google account. Please sign up first.',
      404,
      'ACCOUNT_NOT_FOUND'
    );
  }

  try {
    const user = await createUser(
      {
        name: googleUser.name || normalizedEmail.split('@')[0],
        email: normalizedEmail,
        passwordHash: null,
        googleSub: googleUser.sub,
      },
      db
    );
    return { user, token: signAuthToken(user), created: true };
  } catch (err) {
    if (err.code === '23505') {
      throw new AppError('Account conflict, please try signing in again', 409, 'EMAIL_EXISTS');
    }
    throw err;
  }
}

export async function getCurrentUser(userId, db = pool) {
  const user = await findUserById(userId, db);
  if (!user) {
    throw new AppError('Session user not found', 401, 'UNAUTHORIZED');
  }
  return user;
}

export async function updateProfile({ userId, name }, db = pool) {
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    throw new AppError('Name must be at least 2 characters', 400, 'VALIDATION_ERROR');
  }

  const trimmedName = name.trim();
  return withTransaction(async (tx) => {
    const user = await updateUserNameAndGroupMembers({ userId, name: trimmedName }, tx);
    if (!user) {
      throw new AppError('Session user not found', 401, 'UNAUTHORIZED');
    }
    return user;
  }, db);
}

export async function changePassword(
  { userId, currentPassword, newPassword, confirmPassword },
  db = pool
) {
  const record = await findUserAuthById(userId, db);
  if (!record) {
    throw new AppError('Session user not found', 401, 'UNAUTHORIZED');
  }

  if (!record.password_hash) {
    throw new AppError('You sign in with Google and have no password', 400, 'NO_PASSWORD_AUTH');
  }

  if (!currentPassword || typeof currentPassword !== 'string') {
    throw new AppError('Current password is required', 400, 'VALIDATION_ERROR');
  }

  const matches = await bcrypt.compare(currentPassword, record.password_hash);
  if (!matches) {
    throw new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
  }

  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400, 'VALIDATION_ERROR');
  }

  if (newPassword !== confirmPassword) {
    throw new AppError('New passwords do not match', 400, 'VALIDATION_ERROR');
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await updateUserPasswordHash({ userId, passwordHash }, db);
  return { ok: true };
}
