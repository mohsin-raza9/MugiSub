'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  UserPlus, Shield, UserX, Search, Edit2, 
  Activity, ListOrdered, CheckCircle2, AlertTriangle, RefreshCw
} from 'lucide-react';

interface UserRecord {
  id: string;
  name: string;
  username: string | null;
  email: string;
  emailVerified: boolean;
  role: string;
  banned: boolean | null;
  banReason: string | null;
  createdAt: string;
  profile?: {
    avatar: string | null;
    country: string | null;
  } | null;
}

interface StatsData {
  totalUsers: number;
  activeUsers: number;
  bannedUsers: number;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [stats, setStats] = useState<StatsData>({ totalUsers: 0, activeUsers: 0, bannedUsers: 0 });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [selectedRole, setSelectedRole] = useState('User');
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      if (!res.ok) {
        throw new Error('Failed to fetch users');
      }
      const data = await res.json();
      setUsers(data.users || []);
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err: any) {
      setNotification({ message: err.message || 'Error loading users', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchUsers();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchUsers]);

  const handleToggleBan = async (user: UserRecord) => {
    const isBanning = !user.banned;
    const reason = isBanning
      ? prompt(`Enter suspension reason for ${user.username || user.email}:`, 'Administrative suspension')
      : null;

    if (isBanning && reason === null) return; // cancelled

    setActionLoading(user.id);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          banned: isBanning,
          banReason: reason,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update user status');

      setNotification({
        message: `User ${isBanning ? 'suspended' : 're-activated'} successfully`,
        type: 'success',
      });
      fetchUsers();
    } catch (err: any) {
      setNotification({ message: err.message || 'Action failed', type: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleUpdateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setActionLoading(editingUser.id);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: editingUser.id,
          role: selectedRole,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update user role');

      setNotification({ message: `Role updated to ${selectedRole}`, type: 'success' });
      setEditingUser(null);
      fetchUsers();
    } catch (err: any) {
      setNotification({ message: err.message || 'Role update failed', type: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="w-full min-h-screen bg-[#b9bdc6] p-6 font-sans text-slate-800">
      {/* Header section */}
      <div className="w-full bg-[#273246] text-white px-4 py-3 rounded-md shadow-md flex justify-between items-center mb-6">
        <h2 className="m-0 text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-2">
          <span className="w-1.5 h-4 bg-blue-500 rounded-xs inline-block"></span>
          Admin Panel &gt; Users Management
        </h2>
        <div className="flex items-center gap-3">
          <button
            onClick={fetchUsers}
            disabled={loading}
            className="flex items-center gap-1.5 text-[11px] bg-slate-700/60 hover:bg-slate-700 px-2.5 py-1 rounded-sm text-slate-200 transition-colors"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <span className="text-[10px] bg-slate-700/60 px-2.5 py-1 rounded-sm text-slate-300 font-mono">v2.4.1-stable</span>
        </div>
      </div>

      {notification && (
        <div
          className={`mb-4 p-3 rounded-sm text-xs font-bold flex items-center justify-between ${
            notification.type === 'success'
              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
              : 'bg-red-100 text-red-800 border border-red-300'
          }`}
        >
          <span>{notification.message}</span>
          <button onClick={() => setNotification(null)} className="text-xs hover:opacity-75">✕</button>
        </div>
      )}

      {/* Main Grid Layout */}
      <div className="w-full grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6 items-start">
        
        {/* Left Column: Users Table */}
        <div className="bg-[#d1d5db] border border-slate-400/60 rounded-md shadow-sm overflow-hidden">
          <div className="bg-[#273246] text-white px-4 py-3 text-xs font-bold flex justify-between items-center">
            <span className="uppercase tracking-wider text-[11px] flex items-center gap-1.5">
              <ListOrdered size={14} className="text-slate-400" /> Users Database Index
            </span>
            <span className="text-[10px] text-slate-300 font-medium">
              Showing {users.length} of {stats.totalUsers} registered
            </span>
          </div>

          {/* Search & Role Filter Header */}
          <div className="bg-[#e2e8f0] p-3 border-b border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
                <Search size={14} />
              </span>
              <input 
                type="text" 
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search users by name, username, email..." 
                className="bg-white border border-slate-400/80 text-xs pl-9 pr-3 py-1.5 w-full rounded-sm placeholder-slate-400 focus:outline-none focus:border-blue-500 font-medium shadow-inner"
              />
            </div>
            
            <div className="flex items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="bg-white border border-slate-400/80 text-xs px-2 py-1.5 rounded-sm focus:outline-none focus:border-blue-500 font-medium"
              >
                <option value="">All Roles</option>
                <option value="User">User</option>
                <option value="Developer">Developer</option>
                <option value="SEO">SEO</option>
                <option value="SuperAdmin">SuperAdmin</option>
              </select>
            </div>
          </div>

          {/* Table Container */}
          <div className="overflow-x-auto w-full bg-white min-h-[300px]">
            {loading ? (
              <div className="flex items-center justify-center h-48 text-slate-500 text-xs font-semibold gap-2">
                <RefreshCw size={16} className="animate-spin text-blue-600" />
                Loading registered accounts...
              </div>
            ) : users.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-slate-500 text-xs">
                <AlertTriangle size={24} className="text-amber-500 mb-2" />
                No users found matching your search criteria.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#334155] text-slate-200 uppercase text-[10px] tracking-wider border-b border-slate-400">
                    <th className="p-3 font-bold">User Details</th>
                    <th className="p-3 font-bold">Email</th>
                    <th className="p-3 font-bold">Role</th>
                    <th className="p-3 font-bold text-center">Status</th>
                    <th className="p-3 font-bold text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {users.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-100/80 bg-white transition-colors">
                      <td className="p-3">
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-800 text-[12px]">{user.name}</span>
                          <span className="text-[10px] text-blue-700 font-mono">@{user.username || 'no-handle'}</span>
                        </div>
                      </td>
                      <td className="p-3 text-slate-600 font-medium">
                        <div className="flex items-center gap-1.5">
                          <span>{user.email}</span>
                          {user.emailVerified && (
                            <span title="Email Verified">
                              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 font-bold text-slate-600">
                        <span className={`px-2 py-0.5 rounded-xs text-[10px] font-bold uppercase tracking-wide
                          ${user.role === 'SuperAdmin' ? 'bg-red-100 text-red-800 border border-red-300' : ''}
                          ${user.role === 'Developer' ? 'bg-purple-100 text-purple-800 border border-purple-300' : ''}
                          ${user.role === 'SEO' ? 'bg-indigo-100 text-indigo-800 border border-indigo-300' : ''}
                          ${user.role === 'User' ? 'bg-slate-100 text-slate-700 border border-slate-300' : ''}
                        `}>
                          {user.role}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <span className={`inline-block text-[9px] font-black px-2.5 py-1 rounded-sm text-white uppercase tracking-widest min-w-[80px] text-center shadow-xs
                          ${user.banned ? 'bg-[#bd2130] border border-[#b21f2d]' : 'bg-[#1e7e34] border border-[#1c7430]'}
                        `}>
                          {user.banned ? 'SUSPENDED' : 'ACTIVE'}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex justify-center items-center gap-1">
                          <button 
                            onClick={() => { setEditingUser(user); setSelectedRole(user.role); }}
                            className="bg-[#4b5563] hover:bg-[#374151] text-white p-1.5 rounded-sm transition-colors shadow-xs" 
                            title="Edit User Role"
                          >
                            <Edit2 size={11} />
                          </button>
                          <button 
                            onClick={() => handleToggleBan(user)}
                            disabled={actionLoading === user.id}
                            className={`p-1.5 rounded-sm transition-colors shadow-xs text-white ${
                              user.banned ? 'bg-[#1e7e34] hover:bg-[#166527]' : 'bg-[#dc3545] hover:bg-[#c82333]'
                            }`}
                            title={user.banned ? 'Re-activate Account' : 'Suspend Account'}
                          >
                            <UserX size={11} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Column: Statistics & Role Edit Modal */}
        <div className="flex flex-col gap-5 w-full">
          
          {editingUser && (
            <div className="bg-white border-2 border-blue-600 rounded-sm shadow-md overflow-hidden animate-fadeIn">
              <div className="bg-[#273246] text-white px-3 py-2 text-xs font-bold uppercase tracking-wider flex justify-between items-center">
                <span>Update User Role</span>
                <button onClick={() => setEditingUser(null)} className="text-white hover:text-slate-300 text-xs">✕</button>
              </div>
              <form onSubmit={handleUpdateRole} className="p-3 flex flex-col gap-3">
                <div>
                  <div className="text-[11px] text-slate-500 font-semibold">Selected User</div>
                  <div className="font-bold text-xs text-slate-800">{editingUser.name} ({editingUser.email})</div>
                </div>
                <div>
                  <label className="text-[11px] text-slate-600 font-bold block mb-1">Assign Role</label>
                  <select
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                    className="w-full border border-slate-300 rounded-sm p-1.5 text-xs font-medium focus:border-blue-500 outline-none"
                  >
                    <option value="User">User</option>
                    <option value="Developer">Developer</option>
                    <option value="SEO">SEO</option>
                    <option value="SuperAdmin">SuperAdmin</option>
                  </select>
                </div>
                <div className="flex gap-2 justify-end mt-1">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-3 py-1 text-xs bg-slate-200 hover:bg-slate-300 rounded-sm font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading === editingUser.id}
                    className="px-3 py-1 text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-sm font-bold disabled:opacity-50"
                  >
                    {actionLoading === editingUser.id ? 'Saving...' : 'Save Role'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* User Stats with Meters */}
          <div className="bg-white border border-slate-400/80 rounded-sm shadow-sm overflow-hidden">
            <div className="bg-[#273246] text-white px-3 py-2 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
              <Activity size={13} /> Platform User Metrics
            </div>
            <div className="p-4 bg-white flex flex-col gap-4 text-xs font-bold text-slate-700">
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-slate-500 font-medium">Total Registered Users</span>
                  <span className="text-slate-900 font-mono text-[13px]">{stats.totalUsers}</span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 border border-slate-300 rounded-xs overflow-hidden shadow-inner">
                  <div className="bg-blue-600 h-full w-full rounded-r-xs"></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-slate-500 font-medium">Active Accounts</span>
                  <span className="text-emerald-700 font-mono text-[13px]">{stats.activeUsers}</span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 border border-slate-300 rounded-xs overflow-hidden shadow-inner">
                  <div 
                    className="bg-emerald-600 h-full rounded-r-xs transition-all duration-500"
                    style={{ width: `${stats.totalUsers > 0 ? (stats.activeUsers / stats.totalUsers) * 100 : 0}%` }}
                  ></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-slate-500 font-medium">Suspended Accounts</span>
                  <span className="text-red-700 font-mono text-[13px]">{stats.bannedUsers}</span>
                </div>
                <div className="w-full bg-slate-200 h-2.5 border border-slate-300 rounded-xs overflow-hidden shadow-inner">
                  <div 
                    className="bg-red-600 h-full rounded-r-xs transition-all duration-500"
                    style={{ width: `${stats.totalUsers > 0 ? (stats.bannedUsers / stats.totalUsers) * 100 : 0}%` }}
                  ></div>
                </div>
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}