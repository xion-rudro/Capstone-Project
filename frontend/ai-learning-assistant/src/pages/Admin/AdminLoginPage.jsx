import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';

import useAuth from '../../context/useAuth';
import adminService from '../../services/adminService';

const AdminLoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { login, isAuthenticated, user } = useAuth();

  useEffect(() => {
    if (isAuthenticated) navigate(user?.isAdmin ? '/admin' : '/dashboard', { replace: true });
  }, [isAuthenticated, user, navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await adminService.login(email, password);
      login(response.user, response.token);
      toast.success('Administrator signed in.');
      navigate('/admin', { replace: true });
    } catch (loginError) {
      const message = loginError.message || 'Administrator sign in failed.';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60 sm:p-9">
        <Link to="/login" className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Student sign in</Link>
        <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-lg shadow-slate-900/15"><ShieldCheck size={27} /></div>
        <p className="text-xs font-bold uppercase tracking-[0.15em] text-emerald-700">Administrator access</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Sign in to admin</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Use the predefined administrator email and password.</p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">Email
            <span className="relative mt-2 block"><Mail size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 w-full rounded-xl border border-slate-200 pl-10 pr-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" placeholder="admin@example.com" /></span>
          </label>
          <label className="block text-sm font-semibold text-slate-700">Password
            <span className="relative mt-2 block"><Lock size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 w-full rounded-xl border border-slate-200 pl-10 pr-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" placeholder="Administrator password" /></span>
          </label>
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          <button type="submit" disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"><KeyRound size={16} />{loading ? 'Signing in…' : 'Sign in as administrator'}</button>
        </form>
      </div>
    </main>
  );
};

export default AdminLoginPage;
