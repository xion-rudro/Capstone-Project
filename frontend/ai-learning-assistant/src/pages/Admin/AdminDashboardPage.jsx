import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Ban, Bot, Clock3, LogOut, RefreshCw, Search, ShieldCheck, Trash2, Users } from 'lucide-react';
import toast from 'react-hot-toast';

import adminService from '../../services/adminService';
import useAuth from '../../context/useAuth';

const MetricCard = ({ title, value, note, icon: Icon, tint }) => (
  <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-slate-500">{title}</p><p className="mt-3 text-3xl font-bold text-slate-900">{value ?? 0}</p><p className="mt-1 text-xs text-slate-400">{note}</p></div><span className={`grid h-11 w-11 place-items-center rounded-xl ${tint}`}><Icon size={20} /></span></div>
  </article>
);

const formatDate = (value) => value ? new Date(value).toLocaleString() : 'Never';

const AdminDashboardPage = () => {
  const { user, logout } = useAuth();
  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [userTotal, setUserTotal] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadDashboard = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const [dashboardData, userData] = await Promise.all([
        adminService.getDashboard(),
        adminService.getUsers(search),
      ]);
      setSummary(dashboardData);
      setUsers(userData.users || []);
      setUserTotal(userData.total || 0);
    } catch (error) {
      toast.error(error.message || 'Could not load admin data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadDashboard(), 0);
    const interval = window.setInterval(() => void loadDashboard(true), 30000);
    return () => { window.clearTimeout(initialLoad); window.clearInterval(interval); };
  }, [loadDashboard]);

  const handleBlock = async (targetUser) => {
    setBusyUserId(String(targetUser._id));
    try {
      await adminService.setUserBlocked(targetUser._id, !targetUser.isBlocked);
      toast.success(targetUser.isBlocked ? 'User unblocked.' : 'User blocked.');
      await loadDashboard(true);
    } catch (error) {
      toast.error(error.message || 'Could not update user access.');
    } finally {
      setBusyUserId('');
    }
  };

  const handleDelete = async (targetUser) => {
    const confirmed = window.confirm(`Delete ${targetUser.email} and their learning data? This cannot be undone.`);
    if (!confirmed) return;
    setBusyUserId(String(targetUser._id));
    try {
      await adminService.deleteUser(targetUser._id);
      toast.success('User and associated learning data deleted.');
      await loadDashboard(true);
    } catch (error) {
      toast.error(error.message || 'Could not delete this user.');
    } finally {
      setBusyUserId('');
    }
  };

  const metrics = summary?.summary;
  if (loading && !summary) return <div className="flex min-h-screen items-center justify-center text-slate-500">Loading admin console…</div>;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl space-y-7">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm sm:px-6">
          <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-slate-900 text-white"><ShieldCheck size={21} /></span><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Administrator console</p><h1 className="mt-1 text-xl font-bold text-slate-900">Learning app overview</h1></div></div>
          <div className="flex items-center gap-3"><span className="hidden text-sm text-slate-500 sm:inline">{user?.email}</span><button type="button" onClick={logout} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"><LogOut size={16} /> Log out</button></div>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard title="Registered users" value={metrics?.totalUsers} note="All student accounts" icon={Users} tint="bg-blue-50 text-blue-700" />
          <MetricCard title="Active users" value={metrics?.activeUsers} note={`Seen in last ${metrics?.activeWindowMinutes || 15} minutes`} icon={Activity} tint="bg-emerald-50 text-emerald-700" />
          <MetricCard title="Blocked accounts" value={metrics?.blockedUsers} note="Cannot use student services" icon={Ban} tint="bg-rose-50 text-rose-700" />
          <MetricCard title="AI requests" value={metrics?.aiRequests24h} note={`${metrics?.failedAiRequests24h || 0} failed in the last 24 hours`} icon={Bot} tint="bg-violet-50 text-violet-700" />
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div><h2 className="font-bold text-slate-900">User accounts</h2><p className="mt-1 text-xs text-slate-500">Block access or remove an account and its learning data.</p></div>
            <label className="relative block w-full sm:w-72"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search name or email" className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" /></label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">User</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Last active</th><th className="px-5 py-3 font-semibold">Joined</th><th className="px-5 py-3 text-right font-semibold">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((account) => (
                  <tr key={account._id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4"><p className="font-semibold text-slate-800">{account.username}</p><p className="mt-1 text-xs text-slate-500">{account.email}</p></td>
                    <td className="px-5 py-4"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${account.isBlocked ? 'bg-rose-50 text-rose-700' : account.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}><span className={`h-1.5 w-1.5 rounded-full ${account.isBlocked ? 'bg-rose-500' : account.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />{account.isBlocked ? 'Blocked' : account.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td className="px-5 py-4 text-xs text-slate-500">{formatDate(account.lastActiveAt)}</td>
                    <td className="px-5 py-4 text-xs text-slate-500">{formatDate(account.createdAt)}</td>
                    <td className="px-5 py-4"><div className="flex justify-end gap-2"><button type="button" disabled={busyUserId === String(account._id)} onClick={() => void handleBlock(account)} className={`rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${account.isBlocked ? 'border-emerald-200 text-emerald-700 hover:bg-emerald-50' : 'border-amber-200 text-amber-700 hover:bg-amber-50'}`}>{account.isBlocked ? 'Unblock' : 'Block'}</button><button type="button" disabled={busyUserId === String(account._id)} onClick={() => void handleDelete(account)} aria-label={`Delete ${account.email}`} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={14} /> Delete</button></div></td>
                  </tr>
                ))}
                {!users.length && <tr><td colSpan="5" className="px-5 py-10 text-center text-sm text-slate-500">No users match this search.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400 sm:px-6">Showing {users.length} of {userTotal} users</div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 className="font-bold text-slate-900">AI request activity</h2><p className="mt-1 text-xs text-slate-500">Request type, user, result, and response time. Prompts and responses are not recorded here.</p></div><span className="inline-flex items-center gap-1.5 text-xs text-slate-400"><RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} /> Refreshes every 30 seconds</span></div>
          {summary?.requestsByAction?.length > 0 && <div className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3 sm:px-6">{summary.requestsByAction.map((item) => <span key={item.action} className="rounded-full bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800">{item.action} <span className="ml-1 text-violet-500">{item.count}</span></span>)}</div>}
          <div className="divide-y divide-slate-100">
            {summary?.recentAiRequests?.map((request) => (
              <div key={request._id} className="grid gap-2 px-5 py-3 text-sm sm:grid-cols-[1.3fr_1fr_0.8fr_1fr_0.8fr] sm:items-center sm:px-6">
                <span className="font-semibold text-slate-800">{request.action}</span>
                <span className="text-xs text-slate-500">{request.userId?.email || 'Deleted user'}</span>
                <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${request.status === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{request.status} · {request.statusCode}</span>
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Clock3 size={13} />{request.durationMs} ms</span>
                <span className="text-xs text-slate-400 sm:text-right">{formatDate(request.createdAt)}</span>
              </div>
            ))}
            {!summary?.recentAiRequests?.length && <div className="px-5 py-10 text-center text-sm text-slate-500">No AI requests in the last 24 hours.</div>}
          </div>
        </section>
      </div>
    </main>
  );
};

export default AdminDashboardPage;
