'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/contexts/AuthContext';
import { adminService, type Investor } from '@/lib/services/investorService';
import { formatDate } from '@/lib/format';
import { AdminLayout } from '../certificates/page';
import { PlusIcon, MagnifyingGlassIcon, XMarkIcon, CheckIcon, PencilIcon, NoSymbolIcon, KeyIcon, LockClosedIcon } from '@heroicons/react/24/outline';

export default function AdminInvestorsPage() {
  const { isAdmin, loading } = useAuth();
  const router = useRouter();
  const [investors, setInvestors] = useState<Investor[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedInvestor, setSelectedInvestor] = useState<Investor | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDeactivate, setConfirmDeactivate] = useState<Investor | null>(null);

  const [resetBusy, setResetBusy] = useState('');

  // Set-password panel. Keyed by investor row id so it cannot stay open
  // against a different investor after the selection changes.
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwShow, setPwShow] = useState(false);

  const [addForm, setAddForm] = useState({
    firstName: '', lastName: '', email: '', phone: '', password: '',
    round: 'Phase 1', originalInvestment: '', originalStakesPurchased: '',
    targetedSubscribers: '', totalSubscribers: '',
    joinDate: new Date().toISOString().split('T')[0],
  });

  const [editForm, setEditForm] = useState({
    firstName: '', lastName: '', email: '', phone: '', round: '', notes: '',
    targetedSubscribers: '', totalSubscribers: '', investedAmount: '',
    credits: '', certificateNumber: '', joinDate: '',
  });

  useEffect(() => {
    if (!loading && !isAdmin) router.push('/');
  }, [isAdmin, loading]);

  useEffect(() => {
    if (isAdmin) {
      adminService.getAllInvestors().then((data) => { setInvestors(data); setDataLoading(false); });
    }
  }, [isAdmin]);

  const filtered = investors.filter((inv) => {
    const q = search.toLowerCase();
    return !q || inv.firstName?.toLowerCase().includes(q) || inv.lastName?.toLowerCase().includes(q) ||
      inv.email?.toLowerCase().includes(q) || inv.investorId?.toLowerCase().includes(q);
  });

  // Admins type counts with commas. Number('12,480') is NaN, which both
  // createInvestor and updateInvestor then skip, so the save would report
  // success having changed nothing. Strip the separators first, and treat
  // anything still unreadable as an error the admin can see rather than a
  // value quietly thrown away. Blank means "leave it alone".
  const readSubscriberCount = (raw: string): number | null | 'invalid' => {
    const cleaned = raw.replace(/[,\s_]/g, '');
    if (cleaned === '') return null;
    const n = Number(cleaned);
    if (!Number.isFinite(n) || n < 0) return 'invalid';
    return Math.round(n);
  };

  const handleAddInvestor = async () => {
    const totalSubs = readSubscriberCount(addForm.totalSubscribers);
    if (totalSubs === 'invalid') {
      setErrorMsg('Total Subscribers must be a whole number, for example 12480. Leave it blank if you do not have the figure yet.');
      return;
    }
    setSaving(true);
    const investment = parseFloat(addForm.originalInvestment) || 0;
    // Credits are entered directly now, the way the partners sheet records
    // them, and the price is whatever those two figures imply. It used to be
    // the other way round, with a $0.01 price that no longer holds for anyone.
    const stakes = Math.max(0, Math.floor(parseFloat(addForm.originalStakesPurchased) || 0));
    const stakePrice = stakes > 0 ? investment / stakes : 0;
    const inv = await adminService.createInvestor({
      firstName: addForm.firstName,
      lastName: addForm.lastName,
      email: addForm.email,
      phone: addForm.phone,
      round: addForm.round,
      originalInvestment: investment,
      originalStakePrice: stakePrice,
      originalStakesPurchased: stakes,
      currentStakesOwned: stakes,
      joinDate: addForm.joinDate,
      targetedSubscribers: addForm.targetedSubscribers,
      // Blank leaves the column at its default of 0.
      ...(totalSubs === null ? {} : { totalSubscribers: totalSubs }),
    });
    if (inv) {
      await adminService.createAuditLog('Investor Created', inv.id, null, { investorId: inv.investorId, email: inv.email });

      // An investor row on its own cannot sign in — provision the auth account too.
      const account = await adminService.createInvestorAccount(inv.id, addForm.email, addForm.password);
      if (account.ok && account.mustSetOwnPassword) {
        await adminService.sendPasswordReset(addForm.email);
      }

      const updated = await adminService.getAllInvestors();
      setInvestors(updated);
      setShowAddForm(false);
      setAddForm({
        firstName: '', lastName: '', email: '', phone: '', password: '',
        round: 'Phase 1', originalInvestment: '', originalStakesPurchased: '',
        targetedSubscribers: '', totalSubscribers: '',
        joinDate: new Date().toISOString().split('T')[0],
      });
      setSuccessMsg(
        account.ok
          ? `Investor ${inv.investorId} created${account.mustSetOwnPassword ? ' — a set-password email was sent.' : ' with a login.'}`
          : `Investor ${inv.investorId} created, but the login could not be set up: ${account.error}`
      );
      setTimeout(() => setSuccessMsg(''), 6000);
    }
    setSaving(false);
  };

  const openEditMode = (inv: Investor) => {
    setEditForm({
      firstName: inv.firstName || '',
      lastName: inv.lastName || '',
      email: inv.email || '',
      phone: inv.phone || '',
      round: inv.round || '',
      notes: inv.notes || '',
      targetedSubscribers: inv.targetedSubscribers || '',
      // Blank rather than '0' for an unset count, so saving an untouched form
      // cannot write a zero over a figure someone meant to leave alone.
      totalSubscribers: inv.totalSubscribers ? String(inv.totalSubscribers) : '',
      // Prefilled with the figure on screen, so an untouched form compares
      // equal and writes nothing to the ledger.
      investedAmount:
        inv.originalInvestment === null || inv.originalInvestment === undefined
          ? ''
          : String(inv.originalInvestment),
      // The holding on screen, not the opening row: that is the figure an
      // admin is looking at when they decide it is wrong.
      credits:
        inv.currentStakesOwned === null || inv.currentStakesOwned === undefined
          ? ''
          : String(inv.currentStakesOwned),
      certificateNumber: inv.certificateNumber || '',
      // The date input needs YYYY-MM-DD; anything else would show as blank and
      // then clear a good date on save.
      joinDate: inv.joinDate ? String(inv.joinDate).slice(0, 10) : '',
    });
    setEditMode(true);
  };

  const handleSendReset = async (inv: Investor) => {
    if (!inv.email) return;
    setResetBusy(inv.id);
    const res = await adminService.sendPasswordReset(inv.email);
    await adminService.createAuditLog('Password Reset Sent', inv.id, null, { email: inv.email });
    setSuccessMsg(res.ok ? `Password reset email sent to ${inv.email}.` : `Could not send reset: ${res.error}`);
    setResetBusy('');
    setTimeout(() => setSuccessMsg(''), 5000);
  };

  const closePasswordPanel = () => {
    setPwFor(null); setPwValue(''); setPwConfirm(''); setPwShow(false);
  };

  const handleSetPassword = async () => {
    if (!selectedInvestor) return;
    if (pwValue.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (pwValue !== pwConfirm) {
      setErrorMsg('The two passwords do not match.');
      return;
    }
    setErrorMsg('');
    setPwBusy(true);

    const res = await adminService.setInvestorPassword(selectedInvestor.id, pwValue);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not set the password.');
      setPwBusy(false);
      return;
    }

    // The password itself is deliberately not recorded - only that it changed,
    // for whom, and which of the three paths the server took.
    await adminService.createAuditLog('Password Set By Admin', selectedInvestor.id, null, {
      email: selectedInvestor.email,
      mode: res.mode,
    });

    const updated = await adminService.getAllInvestors();
    setInvestors(updated);
    setSelectedInvestor(updated.find((i) => i.id === selectedInvestor.id) || null);

    const what =
      res.mode === 'created'
        ? `Login created for ${selectedInvestor.email} and the password set. They can sign in now.`
        : res.mode === 'relinked'
          ? `An existing login for ${selectedInvestor.email} was found, linked to this investor, and its password set.`
          : `Password updated for ${selectedInvestor.email}.`;
    // No email goes out, so say so rather than let an admin assume one did.
    setSuccessMsg(
      what +
      ' No email was sent - tell them the new password yourself.' +
      (res.emailConfirmed === false
        ? ' Warning: the address is still unconfirmed, so sign-in may be refused.'
        : '')
    );
    closePasswordPanel();
    setPwBusy(false);
    setTimeout(() => setSuccessMsg(''), 10000);
  };

  const handleSaveEdit = async () => {
    if (!selectedInvestor) return;
    const totalSubs = readSubscriberCount(editForm.totalSubscribers);
    if (totalSubs === 'invalid') {
      setErrorMsg('Total Subscribers must be a whole number, for example 12480. Leave it blank to keep the figure already stored.');
      return;
    }

    // The invested amount is corrected through the ledger, not on the investor
    // row, so it is resolved here and applied separately below. Unchanged or
    // blank means the ledger is left completely alone.
    const investedRaw = editForm.investedAmount.replace(/[$,\s_]/g, '');
    let newInvestment: number | null = null;
    if (investedRaw !== '') {
      const parsed = Number(investedRaw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setErrorMsg('Investment Amount must be an amount in dollars, for example 2000.00.');
        return;
      }
      const rounded = Math.round(parsed * 100) / 100;
      const current = Math.round((selectedInvestor.originalInvestment || 0) * 100) / 100;
      if (rounded !== current) newInvestment = rounded;
    }

    // Credits go through the same ledger row as the amount, for the same
    // reason: current_stakes_owned is derived and a figure typed onto the
    // investor row would not survive the next transaction.
    const creditsRaw = editForm.credits.replace(/[,\s_]/g, '');
    let newCredits: number | null = null;
    if (creditsRaw !== '') {
      const parsed = Number(creditsRaw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setErrorMsg('Credits must be a whole number, for example 160000.');
        return;
      }
      const rounded = Math.round(parsed);
      if (rounded !== Number(selectedInvestor.currentStakesOwned || 0)) newCredits = rounded;
    }

    const joinDateRaw = editForm.joinDate.trim();
    if (joinDateRaw !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(joinDateRaw)) {
      setErrorMsg('Join Date must be a date, for example 2026-09-14.');
      return;
    }

    setErrorMsg('');
    setSaving(true);
    const ok = await adminService.updateInvestor(selectedInvestor.id, {
      firstName: editForm.firstName,
      lastName: editForm.lastName,
      email: editForm.email,
      phone: editForm.phone,
      round: editForm.round,
      notes: editForm.notes,
      targetedSubscribers: editForm.targetedSubscribers,
      certificateNumber: editForm.certificateNumber,
      // A blank box leaves the stored date exactly as it was.
      ...(joinDateRaw === '' ? {} : { joinDate: joinDateRaw }),
      // A blank box leaves the stored count exactly as it was.
      ...(totalSubs === null ? {} : { totalSubscribers: totalSubs }),
    });
    // Applied after the profile write and only when something actually
    // changed, so a routine edit of a phone number never rewrites a ledger
    // row. Both figures go in one call because they share the opening row -
    // writing them separately would compute the price per credit twice, the
    // first time against a figure already on its way out.
    if (ok && (newInvestment !== null || newCredits !== null)) {
      const res = await adminService.updateInvestorOpeningPosition(selectedInvestor.id, {
        ...(newInvestment === null ? {} : { amount: newInvestment }),
        ...(newCredits === null ? {} : { credits: newCredits }),
      });
      if (!res.ok) {
        setErrorMsg(`Profile saved, but the ledger could not be updated: ${res.error}`);
        setSaving(false);
        return;
      }
      if (newInvestment !== null) {
        await adminService.createAuditLog(
          'Investment Amount Updated', selectedInvestor.id,
          { originalInvestment: selectedInvestor.originalInvestment },
          { originalInvestment: newInvestment }
        );
      }
      if (newCredits !== null) {
        await adminService.createAuditLog(
          'Credits Updated', selectedInvestor.id,
          { currentStakesOwned: selectedInvestor.currentStakesOwned },
          { currentStakesOwned: newCredits }
        );
      }
    }

    if (ok) {
      await adminService.createAuditLog('Investor Updated', selectedInvestor.id,
        { firstName: selectedInvestor.firstName, lastName: selectedInvestor.lastName, email: selectedInvestor.email },
        { firstName: editForm.firstName, lastName: editForm.lastName, email: editForm.email }
      );
      const updated = await adminService.getAllInvestors();
      setInvestors(updated);
      const refreshed = updated.find(i => i.id === selectedInvestor.id) || null;
      setSelectedInvestor(refreshed);
      setEditMode(false);
      setSuccessMsg('Investor updated successfully.');
      setTimeout(() => setSuccessMsg(''), 4000);
    } else {
      // Without this a rejected write left the form open and unchanged, which
      // reads as the field simply not being editable.
      setErrorMsg('Could not save the changes. Please check the values and try again.');
    }
    setSaving(false);
  };

  const handleDeactivate = async (inv: Investor) => {
    setSaving(true);
    const newStatus = inv.accountStatus === 'active' ? 'inactive' : 'active';
    // Routed through the server rather than updating the row directly: only the
    // server holds the service-role key needed to revoke the investor's live
    // sessions, so the lockout takes effect now instead of at token expiry.
    const res = await fetch('/api/admin/investors/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ investorRowId: inv.id, status: newStatus }),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      setSaving(false);
      setErrorMsg(result?.error || 'Failed to update the account status. Please try again.');
      setTimeout(() => setErrorMsg(''), 6000);
      return;
    }

    await adminService.createAuditLog(
      newStatus === 'inactive' ? 'Investor Deactivated' : 'Investor Activated',
      inv.id, { accountStatus: inv.accountStatus }, { accountStatus: newStatus }
    );
    const updated = await adminService.getAllInvestors();
    setInvestors(updated);
    const refreshed = updated.find(i => i.id === inv.id) || null;
    setSelectedInvestor(refreshed);
    setConfirmDeactivate(null);
    setSuccessMsg(
      newStatus === 'inactive'
        ? `Investor deactivated${result?.sessionsRevoked ? ' and signed out of all devices' : ''}.`
        : 'Investor activated successfully.'
    );
    setTimeout(() => setSuccessMsg(''), 4000);
    setSaving(false);
  };

  if (loading) return <div className="min-h-screen bg-background flex items-center justify-center"><p className="text-muted-foreground">Loading...</p></div>;
  if (!isAdmin) return null;

  const formatStakes = (val: number) => new Intl.NumberFormat('en-US').format(val || 0);
  const formatCurrency = (val: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val || 0);

  return (
    <AdminLayout activeId="investors">
      <div className="p-4 lg:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-white text-2xl font-bold">Investors</h1>
              <p className="text-muted-foreground text-sm mt-1">{investors.length} total investors</p>
            </div>
            <button
              onClick={() => setShowAddForm(true)}
              className="flex items-center gap-2 bg-primary hover:bg-primary/90 text-white px-4 py-2 rounded-xl text-sm font-bold transition-all"
            >
              <PlusIcon className="w-4 h-4" />
              Add Investor
            </button>
          </div>

          {successMsg && (
            <div className="bg-green-500/10 border border-green-500/30 rounded-xl px-4 py-3 flex items-center gap-2">
              <CheckIcon className="w-4 h-4 text-green-400" />
              <p className="text-green-400 text-sm">{successMsg}</p>
            </div>
          )}

          {errorMsg && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
              <p className="text-red-400 text-sm">{errorMsg}</p>
            </div>
          )}

          {/* Add investor form */}
          {showAddForm && (
            <div className="bg-card border border-border rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-white font-bold">Add New Investor</h3>
                <button onClick={() => setShowAddForm(false)} className="text-muted-foreground hover:text-white">
                  <XMarkIcon className="w-5 h-5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                {[
                  { key: 'firstName', label: 'First Name', placeholder: 'Alex' },
                  { key: 'lastName', label: 'Last Name', placeholder: 'Rivera' },
                  { key: 'email', label: 'Email', placeholder: 'alex@example.com' },
                  { key: 'phone', label: 'Phone', placeholder: '+1-555-0100' },
                  { key: 'password', label: 'Password (blank = email them a set-password link)', placeholder: 'At least 8 characters', type: 'password' },
                  { key: 'round', label: 'Round', placeholder: 'Phase 1' },
                  { key: 'joinDate', label: 'Join Date', placeholder: '', type: 'date' },
                  { key: 'originalInvestment', label: 'Investment Amount ($)', placeholder: '500.00' },
                  { key: 'originalStakesPurchased', label: 'Credits', placeholder: '100000' },
                  { key: 'targetedSubscribers', label: 'Targeted Subscribers', placeholder: 'e.g. 100, 75+ or 3-6+' },
                  { key: 'totalSubscribers', label: 'Total Subscribers', placeholder: 'Whole number, e.g. 12480' },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="text-xs text-muted-foreground font-medium mb-1.5 block">{field.label}</label>
                    <input
                      type={field.type || 'text'}
                      value={(addForm as any)[field.key]}
                      onChange={(e) => setAddForm({ ...addForm, [field.key]: e.target.value })}
                      placeholder={field.placeholder}
                      className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-white text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary transition-colors"
                    />
                  </div>
                ))}
              </div>
              <div className="flex gap-3">
                <button onClick={() => setShowAddForm(false)} className="flex-1 bg-background border border-border text-white py-2.5 rounded-xl text-sm font-medium transition-all">Cancel</button>
                <button onClick={handleAddInvestor} disabled={saving} className="flex-1 bg-primary hover:bg-primary/90 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-all">
                  {saving ? 'Creating...' : 'Create Investor'}
                </button>
              </div>
            </div>
          )}

          {/* Search */}
          <div className="relative">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or investor ID..."
              className="w-full bg-card border border-border rounded-xl pl-10 pr-4 py-3 text-white text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary transition-colors"
            />
          </div>

          {/* Investor table */}
          <div className="bg-card border border-border rounded-xl overflow-hidden">
            {dataLoading ? (
              <div className="p-4 space-y-3">{[1,2,3].map((i) => <div key={i} className="animate-pulse h-12 bg-border/30 rounded" />)}</div>
            ) : (
              <div className="overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
                <table className="min-w-full w-max text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      {['Investor ID', 'Name', 'Email', 'Credits', 'Total Invested', 'Round', 'Login', 'Status'].map((h) => (
                        <th key={h} className="text-left px-4 py-3 text-xs text-muted-foreground font-semibold whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((inv) => (
                      <tr key={inv.id} className="border-b border-border/50 hover:bg-primary/5 transition-colors cursor-pointer" onClick={() => { setSelectedInvestor(inv); setEditMode(false); }}>
                        <td className="px-4 py-3 text-primary font-bold text-xs">{inv.investorId}</td>
                        <td className="px-4 py-3 text-white whitespace-nowrap">{inv.firstName} {inv.lastName}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">{inv.email}</td>
                        <td className="px-4 py-3 text-white">{formatStakes(inv.currentStakesOwned)}</td>
                        {/* Total, not the opening amount: originalInvestment
                            never grows when more stakes are bought. */}
                        <td className="px-4 py-3 text-white text-xs">{formatCurrency(inv.totalInvestment)}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">{inv.round}</td>
                        <td className="px-4 py-3">
                          {inv.userId ? (
                            <span className="text-xs text-muted-foreground">Linked</span>
                          ) : (
                            <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-orange-500/15 text-orange-400" title="No account — this investor cannot sign in">
                              No login
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${inv.accountStatus === 'active' ? 'badge-green' : 'bg-gray-500/20 text-gray-400'}`}>
                            {inv.accountStatus?.toUpperCase()}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filtered.length === 0 && (
                  <div className="p-8 text-center"><p className="text-muted-foreground text-sm">No investors found.</p></div>
                )}
              </div>
            )}
          </div>

          {/* Investor detail panel */}
          {selectedInvestor && (
            <div className="bg-card border border-border rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-white font-bold">{selectedInvestor.firstName} {selectedInvestor.lastName} — {selectedInvestor.investorId}</h3>
                <div className="flex items-center gap-2">
                  {!editMode && (
                    <>
                      <button
                        onClick={() => openEditMode(selectedInvestor)}
                        className="flex items-center gap-1.5 text-xs bg-primary/10 hover:bg-primary/20 text-primary px-3 py-1.5 rounded-lg transition-all"
                      >
                        <PencilIcon className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      {/* Disabled without a linked login: resetPasswordForEmail
                          reports success for an address with no account, so this
                          button used to claim an email had been sent when none
                          could be. Create Login is the action for that case. */}
                      <button
                        onClick={() => handleSendReset(selectedInvestor)}
                        disabled={resetBusy === selectedInvestor.id || !selectedInvestor.email || !selectedInvestor.userId}
                        title={selectedInvestor.userId
                          ? 'Email a password reset link'
                          : 'This investor has no login yet - use Create Login'}
                        className="flex items-center gap-1.5 text-xs bg-white/5 hover:bg-white/10 disabled:opacity-50 text-muted-foreground hover:text-white px-3 py-1.5 rounded-lg transition-all"
                      >
                        <KeyIcon className="w-3.5 h-3.5" />
                        {resetBusy === selectedInvestor.id ? 'Sending...' : 'Reset Password'}
                      </button>
                      <button
                        onClick={() => {
                          setPwFor(selectedInvestor.id);
                          setPwValue(''); setPwConfirm(''); setPwShow(false);
                          setErrorMsg('');
                        }}
                        title={selectedInvestor.userId
                          ? 'Set a new password for this investor'
                          : 'Create this investor a login and set its password'}
                        className="flex items-center gap-1.5 text-xs bg-primary/10 hover:bg-primary/20 text-primary px-3 py-1.5 rounded-lg transition-all"
                      >
                        <LockClosedIcon className="w-3.5 h-3.5" />
                        {selectedInvestor.userId ? 'Set Password' : 'Create Login'}
                      </button>
                      <button
                        onClick={() => setConfirmDeactivate(selectedInvestor)}
                        className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-all ${
                          selectedInvestor.accountStatus === 'active' ?'bg-red-500/10 hover:bg-red-500/20 text-red-400' :'bg-green-500/10 hover:bg-green-500/20 text-green-400'
                        }`}
                      >
                        <NoSymbolIcon className="w-3.5 h-3.5" />
                        {selectedInvestor.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </>
                  )}
                  <button onClick={() => { setSelectedInvestor(null); setEditMode(false); }} className="text-muted-foreground hover:text-white ml-1">
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Confirm deactivate dialog */}
              {confirmDeactivate && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 mb-4">
                  <p className="text-red-300 text-sm font-semibold mb-2">
                    {confirmDeactivate.accountStatus === 'active' ? 'Deactivate' : 'Activate'} {confirmDeactivate.firstName} {confirmDeactivate.lastName}?
                  </p>
                  <p className="text-muted-foreground text-xs mb-3">
                    {confirmDeactivate.accountStatus === 'active' ?'They will be signed out of every device straight away and cannot log in again until reactivated. Their data and credits are preserved.' :'This will restore the investor\'s access to the portal.'}
                  </p>
                  <div className="flex gap-2">
                    <button onClick={() => setConfirmDeactivate(null)} className="flex-1 bg-background border border-border text-white py-2 rounded-xl text-xs font-medium">Cancel</button>
                    <button
                      onClick={() => handleDeactivate(confirmDeactivate)}
                      disabled={saving}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold disabled:opacity-50 ${confirmDeactivate.accountStatus === 'active' ? 'bg-red-500 hover:bg-red-600 text-white' : 'bg-green-500 hover:bg-green-600 text-white'}`}
                    >
                      {saving ? 'Processing...' : (confirmDeactivate.accountStatus === 'active' ? 'Confirm Deactivate' : 'Confirm Activate')}
                    </button>
                  </div>
                </div>
              )}

              {/* Set password / create login */}
              {pwFor === selectedInvestor.id && !editMode && (
                <div className="bg-primary/5 border border-primary/30 rounded-xl p-4 mb-4">
                  <p className="text-white text-sm font-semibold mb-1">
                    {selectedInvestor.userId
                      ? 'Set a new portal password'
                      : 'Create a login and set its password'}
                  </p>
                  <p className="text-muted-foreground text-xs mb-3">
                    {selectedInvestor.userId
                      ? `This replaces the password for ${selectedInvestor.email} straight away. No email is sent, so pass the new one on yourself.`
                      : `${selectedInvestor.email} has no login yet. This creates one, confirms the address and sets the password, so they can sign in immediately.`}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-2">
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">New Password</label>
                      <input
                        type={pwShow ? 'text' : 'password'}
                        value={pwValue}
                        onChange={(e) => setPwValue(e.target.value)}
                        placeholder="At least 8 characters"
                        autoComplete="new-password"
                        className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-white text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary transition-colors"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">Confirm Password</label>
                      <input
                        type={pwShow ? 'text' : 'password'}
                        value={pwConfirm}
                        onChange={(e) => setPwConfirm(e.target.value)}
                        placeholder="Type it again"
                        autoComplete="new-password"
                        className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-white text-sm placeholder:text-muted-foreground/50 focus:outline-none focus:border-primary transition-colors"
                      />
                    </div>
                  </div>
                  {pwValue.length > 0 && pwConfirm.length > 0 && pwValue !== pwConfirm && (
                    <p className="text-red-400 text-xs mb-2">The two passwords do not match.</p>
                  )}
                  <label className="flex items-center gap-2 text-xs text-muted-foreground mb-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pwShow}
                      onChange={(e) => setPwShow(e.target.checked)}
                      className="rounded border-border"
                    />
                    Show password
                  </label>
                  <div className="flex gap-2">
                    <button
                      onClick={closePasswordPanel}
                      className="flex-1 bg-background border border-border text-white py-2 rounded-xl text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSetPassword}
                      disabled={pwBusy || pwValue.length < 8 || pwValue !== pwConfirm}
                      className="flex-1 bg-primary hover:bg-primary/90 disabled:opacity-50 text-white py-2 rounded-xl text-xs font-bold"
                    >
                      {pwBusy
                        ? 'Saving...'
                        : selectedInvestor.userId ? 'Set Password' : 'Create Login & Set Password'}
                    </button>
                  </div>
                </div>
              )}

              {/* Edit form */}
              {editMode ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      { key: 'firstName', label: 'First Name' },
                      { key: 'lastName', label: 'Last Name' },
                      { key: 'email', label: 'Email' },
                      { key: 'phone', label: 'Phone' },
                      { key: 'round', label: 'Round' },
                      { key: 'investedAmount', label: 'Investment Amount ($)', placeholder: 'e.g. 2000.00' },
                      { key: 'credits', label: 'SeeItCookIt Credits', placeholder: 'Whole number, e.g. 160000' },
                      { key: 'certificateNumber', label: 'Certificate Number', placeholder: 'e.g. CERT-CN-000031' },
                      { key: 'joinDate', label: 'Join Date', placeholder: 'YYYY-MM-DD' },
                      { key: 'targetedSubscribers', label: 'Targeted Subscribers', placeholder: 'e.g. 100, 75+ or 3-6+' },
                      { key: 'totalSubscribers', label: 'Total Subscribers', placeholder: 'Whole number, e.g. 12480' },
                    ].map((field) => (
                      <div key={field.key}>
                        <label className="text-xs text-muted-foreground font-medium mb-1.5 block">{field.label}</label>
                        <input
                          type="text"
                          placeholder={(field as any).placeholder || ''}
                          value={(editForm as any)[field.key]}
                          onChange={(e) => setEditForm({ ...editForm, [field.key]: e.target.value })}
                          className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-primary transition-colors"
                        />
                      </div>
                    ))}
                    <div className="sm:col-span-2">
                      <label className="text-xs text-muted-foreground font-medium mb-1.5 block">Notes</label>
                      <textarea
                        value={editForm.notes}
                        onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                        rows={2}
                        className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-primary transition-colors resize-none"
                      />
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => setEditMode(false)} className="flex-1 bg-background border border-border text-white py-2.5 rounded-xl text-sm font-medium">Cancel</button>
                    <button onClick={handleSaveEdit} disabled={saving} className="flex-1 bg-primary hover:bg-primary/90 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold">
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Certificate #', value: selectedInvestor.certificateNumber },
                    { label: 'Email', value: selectedInvestor.email },
                    { label: 'Phone', value: selectedInvestor.phone || '—' },
                    { label: 'Join Date', value: formatDate(selectedInvestor.joinDate) },
                    { label: 'Round', value: selectedInvestor.round || '—' },
                    { label: 'Status', value: selectedInvestor.accountStatus || '—' },
                    { label: 'Login', value: selectedInvestor.userId ? 'Linked' : 'No account — cannot sign in' },
                    { label: 'Original Investment', value: formatCurrency(selectedInvestor.originalInvestment) },
                    { label: 'Total Investment', value: formatCurrency(selectedInvestor.totalInvestment) },
                    { label: 'Targeted Subscribers', value: selectedInvestor.targetedSubscribers || '—' },
                    { label: 'Total Subscribers', value: formatStakes(selectedInvestor.totalSubscribers) },
                    { label: 'Original Credits', value: formatStakes(selectedInvestor.originalStakesPurchased) },
                    { label: 'Additional Credits', value: formatStakes(selectedInvestor.additionalStakesPurchased) },
                    { label: 'Current Credits', value: formatStakes(selectedInvestor.currentStakesOwned) },
                    { label: 'Credits Sold', value: formatStakes(selectedInvestor.stakesSold) },
                    { label: 'Credits Transferred', value: formatStakes(selectedInvestor.stakesTransferred) },
                    { label: 'Repurchased', value: formatStakes(selectedInvestor.stakesRepurchased) },
                    { label: 'Beneficiary', value: selectedInvestor.beneficiaryName || '—' },
                    { label: 'Creator Program', value: selectedInvestor.creatorProgramStatus ? 'Active' : 'Not Active' },
                  ].map((field, i) => (
                    <div key={i} className="border-b border-border/30 pb-3">
                      <p className="text-xs text-muted-foreground font-semibold tracking-widest mb-0.5">{field.label.toUpperCase()}</p>
                      <p className="text-white text-sm">{field.value}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
    </AdminLayout>
  );
}
