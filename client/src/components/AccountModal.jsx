import { useEffect, useState } from 'react';
import { Loader2, Shield, Trash2, UserRound, X } from 'lucide-react';
import {
  deleteAccount,
  fetchAdminUsers,
  updateProfile,
  updateUserRole,
} from '../api/authApi';

export function AccountModal({ isOpen, user, onClose, onUserUpdated, onAccountDeleted }) {
  const [name, setName] = useState(user.name);
  const [deletePassword, setDeletePassword] = useState('');
  const [adminUsers, setAdminUsers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!isOpen || user.role !== 'admin') return;
    let active = true;
    fetchAdminUsers()
      .then(({ users }) => {
        if (active) setAdminUsers(users);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isOpen, user.role]);

  if (!isOpen) return null;

  const saveProfile = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { user: updatedUser } = await updateProfile(name);
      onUserUpdated(updatedUser);
      setNotice('Profile updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await deleteAccount(deletePassword);
      onAccountDeleted();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (target, role) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { user: updatedUser } = await updateUserRole(target.id, role);
      setAdminUsers((current) => current.map((item) => item.id === target.id ? updatedUser : item));
      setNotice(`${updatedUser.name}'s role updated.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="accent-soft-bg accent-text flex h-10 w-10 items-center justify-center rounded-xl">
              <UserRound className="h-5 w-5" />
            </div>
            <div>
              <h2 id="account-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Account profile
              </h2>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close account settings" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

        <form onSubmit={saveProfile} className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            Display name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
              autoComplete="name"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[var(--accent-500)] focus:ring-2 focus:ring-[var(--accent-glow)] focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </label>
          <button type="submit" disabled={busy} className="accent-bg inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Save profile
          </button>
        </form>

        <div className="mt-5 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <Shield className="accent-text h-4 w-4" />
          <span>Role: <strong className="capitalize">{user.role}</strong></span>
          <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
            {user.emailVerified ? 'Email verified' : 'Email not verified'}
          </span>
        </div>

        {user.role === 'admin' && (
          <section className="mt-6">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">User access</h3>
            <p className="mt-1 text-xs text-slate-500">Administrator access is limited to addresses listed in ADMIN_EMAILS.</p>
            <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
              {adminUsers.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{item.name}</p>
                    <p className="truncate text-xs text-slate-500">{item.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs capitalize text-slate-500">{item.role}</span>
                    {item.id !== user.id && item.emailVerified && (item.role === 'admin' ? !item.adminEligible : item.adminEligible) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => changeRole(item, item.role === 'admin' ? 'user' : 'admin')}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {item.role === 'admin' ? 'Demote' : 'Promote'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {adminUsers.length === 0 && <p className="p-3 text-sm text-slate-500">No user accounts found.</p>}
            </div>
          </section>
        )}

        <form onSubmit={handleDelete} className="mt-6 rounded-xl border border-rose-200 bg-rose-50/60 p-4">
          <h3 className="text-sm font-semibold text-rose-900">Delete account and data</h3>
          <p className="mt-1 text-xs leading-relaxed text-rose-800">
            This permanently deletes your account, resume analyses, and interview sessions. Enter your current password to confirm.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="password"
              autoComplete="current-password"
              required
              value={deletePassword}
              onChange={(event) => setDeletePassword(event.target.value)}
              placeholder="Current password"
              className="min-w-0 flex-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-rose-400 focus:outline-hidden"
            />
            <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60">
              <Trash2 className="h-3.5 w-3.5" />
              Delete account
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
