import { apiFetch } from '../../api/client.js';

export function registerUser({ name, email, password }) {
  return apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name, email, password },
  });
}

export function loginUser({ email, password }) {
  return apiFetch('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function googleLoginUser({ idToken, password, mode }) {
  return apiFetch('/api/auth/google', {
    method: 'POST',
    body: { idToken, password, mode },
  });
}

export function logoutUser() {
  return apiFetch('/api/auth/logout', { method: 'POST' });
}

export function fetchCurrentUser() {
  return apiFetch('/api/auth/me');
}

export function updateProfileName(name) {
  return apiFetch('/api/auth/profile', {
    method: 'PATCH',
    body: { name },
  });
}

export function changePassword({ currentPassword, newPassword, confirmPassword }) {
  return apiFetch('/api/auth/password', {
    method: 'PUT',
    body: { currentPassword, newPassword, confirmPassword },
  });
}
