/**
 * Invoices View - Monthly Uninvoiced Billing & Generated Invoice Ledger
 * Populates uninvoiced due items by Month/Year with Candidate Name, Ref No, Employer, Due Date, and Amount,
 * allowing multi-select check & Generate Invoice, plus Printable Invoice View.
 */

function InvoicesView({ state }) {
  const { useState, useMemo, useEffect } = React;
  const { claims = [], milestones = [], candidates = [], disputes = [], invoices = [], caseManagers = [], currentUser = {}, settings = {} } = state || {};
  const isAdminOrSuper = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';
  const currency = settings.currency || 'BHD';

  const [activeTab, setActiveTab] = useState('uninvoiced'); // 'uninvoiced' | 'invoices'
  const [scopeFilter, setScopeFilter] = useState(() => {
    const saved = sessionStorage.getItem('sands_claims_inv_scope');
    return saved === 'global' ? 'global' : 'mine';
  });
  const [selectedCaseManager, setSelectedCaseManager] = useState('');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unsettled' | 'settled' | 'disputed' | 'terminated'
  const [invoiceCountFilter, setInvoiceCountFilter] = useState('uninvoiced'); // 'uninvoiced' | 'unpaid' | 'invoiced' | 'all'
  const [selectedEmployer, setSelectedEmployer] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClaimIds, setSelectedClaimIds] = useState([]);

  // Invoice Report Tab Filters (with Month/Year or From/To Date)
  const nowObj = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const defaultRepMonth = `${nowObj.getFullYear()}-${pad2(nowObj.getMonth() + 1)}`;
  const defaultRepStart = `${defaultRepMonth}-01`;
  const defaultRepEnd = `${defaultRepMonth}-${pad2(new Date(nowObj.getFullYear(), nowObj.getMonth() + 1, 0).getDate())}`;
  const [reportMonth, setReportMonth] = useState(defaultRepMonth);
  const [reportDateFrom, setReportDateFrom] = useState(defaultRepStart);
  const [reportDateTo, setReportDateTo] = useState(defaultRepEnd);
  const [reportBillingFilter, setReportBillingFilter] = useState('all'); // 'all' | 'invoiced' | 'uninvoiced'

  const handleReportMonthChange = (ym) => {
    setReportMonth(ym);
    if (!ym) return;
    const [yStr, mStr] = ym.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    if (!y || !m) return;
    const endDay = new Date(y, m, 0).getDate();
    setReportDateFrom(`${ym}-01`);
    setReportDateTo(`${ym}-${pad2(endDay)}`);
  };

  useEffect(() => {
    setScopeFilter('mine');
    setSelectedCaseManager('');
    setDueFrom('');
    setDueTo('');
    setStatusFilter('all');
    setInvoiceCountFilter('uninvoiced');
  }, [currentUser?.id, currentUser?.role]);

  const handleScopeChange = (val) => {
    setScopeFilter(val);
    sessionStorage.setItem('sands_claims_inv_scope', val);
  };

  // Generate Invoice Modal state
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [invoiceDueDate, setInvoiceDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Print / View Invoice Modal state
  const [viewInvoice, setViewInvoice] = useState(null);
  // Claim Invoice History Modal state
  const [claimHistoryItem, setClaimHistoryItem] = useState(null);
  // Invoice Activity Logs state
  const [invoiceLogs, setInvoiceLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logActionFilter, setLogActionFilter] = useState('all');
  const [logSearch, setLogSearch] = useState('');

  const fetchInvoiceLogs = async () => {
    if (!window.api?.invoices?.logs) return;
    setLogsLoading(true);
    try {
      const res = await window.api.invoices.logs();
      setInvoiceLogs(Array.isArray(res?.logs) ? res.logs : []);
    } catch (e) {
      console.error('Failed to load invoice logs', e);
    } finally {
      setLogsLoading(false);
    }
  };

  const fetchLatestInvoices = async () => {
    if (!window.api?.invoices?.getAll) return;
    try {
      const res = await window.api.invoices.getAll();
      if (Array.isArray(res?.invoices) && window.AppStore?.setState) {
        window.AppStore.setState({ invoices: res.invoices });
      }
    } catch (e) {
      console.error('Failed to load invoices', e);
    }
  };

  useEffect(() => {
    fetchLatestInvoices();
    fetchInvoiceLogs();
  }, [currentUser?.id]);

  useEffect(() => {
    if (activeTab === 'logs') {
      fetchInvoiceLogs();
    } else if (activeTab === 'invoices') {
      fetchLatestInvoices();
    }
  }, [activeTab]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return (invoiceLogs || []).filter(l => {
      if (logActionFilter !== 'all' && String(l.action || '').toUpperCase() !== logActionFilter) return false;
      if (!q) return true;
      return (
        String(l.entity_ref || '').toLowerCase().includes(q) ||
        String(l.user_full_name || '').toLowerCase().includes(q) ||
        String(l.username || '').toLowerCase().includes(q) ||
        String(l.details || '').toLowerCase().includes(q) ||
        String(l.action || '').toLowerCase().includes(q)
      );
    });
  }, [invoiceLogs, logActionFilter, logSearch]);

  const candidateMap = useMemo(() => {
    const map = {};
    (candidates || []).forEach(c => { map[Number(c.id)] = c; });
    return map;
  }, [candidates]);

  const milestoneMap = useMemo(() => {
    const map = {};
    (milestones || []).forEach(m => { map[Number(m.id)] = m; });
    return map;
  }, [milestones]);

  const claimInvoiceCountMap = useMemo(() => {
    const map = {};
    (invoices || []).forEach(inv => {
      if (String(inv.status || '').toLowerCase() === 'cancelled') return;
      const ids = new Set([
        ...(inv.claim_ids || []).map(Number),
        ...(inv.items || []).filter(it => it.claim_id).map(it => Number(it.claim_id))
      ]);
      ids.forEach(cid => {
        if (!map[cid]) map[cid] = { count: 0, invoiceNos: [], invoices: [] };
        map[cid].count += 1;
        if (inv.invoice_no) map[cid].invoiceNos.push(inv.invoice_no);
        map[cid].invoices.push(inv);
      });
    });
    return map;
  }, [invoices]);

  // All claims enriched with Candidate Name, Ref, Employer, Due Date, Amount, Disputed Status & Invoice Generation Count
  const uninvoicedItems = useMemo(() => {
    return (claims || [])
      .map(cl => {
        const cand = candidateMap[Number(cl.candidate_id)] || {};
        const ms = milestoneMap[Number(cl.milestone_id)] || {};
        const linkedDisp = window.getDisputeForRow
          ? window.getDisputeForRow(disputes, { claim_id: cl.id, milestone_id: cl.milestone_id })
          : null;
        const st = String(cl.status || '').toLowerCase();
        const isDisputed = st === 'disputed' || st === 'terminated' || Boolean(linkedDisp);
        const dueDate = ms.due_date || cl.claim_date || (cl.created_at ? String(cl.created_at).slice(0, 10) : '');
        const invMeta = claimInvoiceCountMap[Number(cl.id)] || { count: 0, invoiceNos: [], invoices: [] };
        return {
          claim_id: Number(cl.id),
          claim_ref: cl.claim_ref || `CLM-${cl.id}`,
          candidate_id: Number(cl.candidate_id),
          candidate_name: cl.candidate_name || cand.full_name || 'Candidate',
          candidate_ref: cl.candidate_ref || cand.ref_no || '',
          candidate_cpr: cl.candidate_cpr || cand.cpr_no || '',
          company_name: cl.company_name || cand.company_name || 'Employer',
          employer_cr: cl.employer_cr || cand.employer_cr || '',
          milestone_title: cl.milestone_title || ms.milestone_title || cl.claim_type || 'Milestone Claim',
          due_date: dueDate,
          amount_bhd: Number(cl.claim_amount_bhd || 0),
          claim_status: cl.status || 'undisputed',
          is_disputed: isDisputed,
          dispute_ref: linkedDisp ? (window.getDisputeRef ? window.getDisputeRef(linkedDisp) : (linkedDisp.dispute_ref || `DISP-${linkedDisp.id}`)) : '',
          dispute_reason: linkedDisp?.dispute_reason || '',
          invoiced_count: invMeta.count,
          invoiced_nos: invMeta.invoiceNos,
          invoiced_list: invMeta.invoices || [],
          case_manager_id: cl.case_manager_id || cand.case_manager_id || null,
          case_manager_name: cl.case_manager_name || cand.case_manager_name || '',
          assigned_case_managers: Array.isArray(cand.assigned_case_managers) ? cand.assigned_case_managers : []
        };
      })
      .sort((a, b) => String(a.due_date || '').localeCompare(String(b.due_date || '')));
  }, [claims, claimInvoiceCountMap, candidateMap, milestoneMap, disputes]);

  const isUserMatch = (cm) => {
    if (!cm || !currentUser) return false;
    if (cm.id && currentUser.id && Number(cm.id) === Number(currentUser.id)) return true;
    const myCode = String(currentUser.case_manager_code || '').trim().toLowerCase();
    const myFull = String(currentUser.full_name || '').trim().toLowerCase();
    const myUser = String(currentUser.username || '').trim().toLowerCase();
    const cmName = String(cm.name || cm.full_name || '').trim().toLowerCase();
    const cmUser = String(cm.username || '').trim().toLowerCase();
    const cmCode = String(cm.code || cm.case_manager_code || '').trim().toLowerCase();
    if (myUser && (cmUser === myUser || cmName === myUser)) return true;
    if (myFull && (cmName === myFull || cmUser === myFull)) return true;
    if (myCode && (cmCode === myCode || cmName === myCode)) return true;
    return false;
  };

  const isMineItem = (it) => {
    if (!currentUser) return false;
    const assigned = Array.isArray(it.assigned_case_managers) ? it.assigned_case_managers : [];
    if (assigned.length > 0 && assigned.some(isUserMatch)) return true;
    if (it.case_manager_id && currentUser.id && Number(it.case_manager_id) === Number(currentUser.id)) return true;
    const cmName = String(it.case_manager_name || '').trim().toLowerCase();
    const myCode = String(currentUser.case_manager_code || '').trim().toLowerCase();
    const myFull = String(currentUser.full_name || '').trim().toLowerCase();
    const myUser = String(currentUser.username || '').trim().toLowerCase();
    if (myCode && cmName === myCode) return true;
    if (myFull && cmName === myFull) return true;
    if (myUser && cmName === myUser) return true;
    return false;
  };

  const claimItemMap = useMemo(() => {
    const map = {};
    (uninvoicedItems || []).forEach(it => {
      map[Number(it.claim_id)] = it;
    });
    return map;
  }, [uninvoicedItems]);

  const isMineInvoice = (inv) => {
    const ids = new Set([
      ...(inv.claim_ids || []).map(Number),
      ...(inv.items || []).filter(it => it.claim_id).map(it => Number(it.claim_id))
    ]);
    for (const cid of ids) {
      const resolved = claimItemMap[cid];
      if (resolved && isMineItem(resolved)) return true;
    }
    const items = Array.isArray(inv.items) ? inv.items : [];
    return items.some(it => {
      if (isMineItem(it)) return true;
      const cand = candidateMap[Number(it.candidate_id)];
      if (cand && isMineItem({
        case_manager_id: cand.case_manager_id,
        case_manager_name: cand.case_manager_name,
        assigned_case_managers: cand.assigned_case_managers
      })) return true;
      return false;
    });
  };

  const matchesCaseManagerFilter = (it, targetCm) => {
    if (!targetCm) return true;
    const t = String(targetCm).trim().toLowerCase();
    if (String(it.case_manager_name || '').trim().toLowerCase() === t) return true;
    const assigned = Array.isArray(it.assigned_case_managers) ? it.assigned_case_managers : [];
    return assigned.some(cm =>
      String(cm.code || cm.case_manager_code || '').trim().toLowerCase() === t ||
      String(cm.name || cm.full_name || '').trim().toLowerCase() === t ||
      String(cm.username || '').trim().toLowerCase() === t
    );
  };

  const scopedUninvoiced = useMemo(() => {
    if (!isAdminOrSuper && scopeFilter === 'mine') {
      return uninvoicedItems.filter(isMineItem);
    }
    return uninvoicedItems;
  }, [uninvoicedItems, isAdminOrSuper, scopeFilter, currentUser]);

  const scopedInvoices = useMemo(() => {
    if (!isAdminOrSuper && scopeFilter === 'mine') {
      return (invoices || []).filter(isMineInvoice);
    }
    return invoices || [];
  }, [invoices, isAdminOrSuper, scopeFilter, currentUser, claimItemMap, candidateMap]);

  const filteredInvoices = useMemo(() => {
    return scopedInvoices.filter(inv => {
      if (selectedCaseManager) {
        const ids = new Set([
          ...(inv.claim_ids || []).map(Number),
          ...(inv.items || []).filter(it => it.claim_id).map(it => Number(it.claim_id))
        ]);
        const matchedByClaim = Array.from(ids).some(cid => {
          const resolved = claimItemMap[cid];
          return resolved && matchesCaseManagerFilter(resolved, selectedCaseManager);
        });
        const items = Array.isArray(inv.items) ? inv.items : [];
        const matchedByItem = items.some(it => {
          if (matchesCaseManagerFilter(it, selectedCaseManager)) return true;
          const cand = candidateMap[Number(it.candidate_id)];
          return cand ? matchesCaseManagerFilter(cand, selectedCaseManager) : false;
        });
        if (!matchedByClaim && !matchedByItem) return false;
      }
      if (selectedEmployer && inv.company_name !== selectedEmployer) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const itemsStr = (inv.items || []).map(it => `${it.candidate_name || ''} ${it.candidate_ref || ''}`).join(' ');
        const hay = `${inv.invoice_no || ''} ${inv.company_name || ''} ${itemsStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedInvoices, selectedCaseManager, selectedEmployer, searchQuery]);

  const employersList = useMemo(() => {
    const set = new Set();
    scopedUninvoiced.forEach(it => { if (it.company_name) set.add(it.company_name); });
    return Array.from(set).sort();
  }, [scopedUninvoiced]);

  const filteredUninvoiced = useMemo(() => {
    const hasSearch = Boolean(searchQuery.trim());
    return scopedUninvoiced.filter(it => {
      const stLower = String(it.claim_status || 'unsettled').toLowerCase();
      const hasPaidInv = (it.invoiced_list || []).some(iv => String(iv.status || '').toLowerCase() === 'paid');
      const isUnpaid = stLower !== 'settled' && !hasPaidInv;

      if (invoiceCountFilter === 'uninvoiced') {
        if (hasSearch) {
          if (it.invoiced_count > 0 && !isUnpaid) return false;
        } else if (it.invoiced_count > 0) {
          return false;
        }
      } else if (invoiceCountFilter === 'unpaid') {
        if (!isUnpaid) return false;
      } else if (invoiceCountFilter === 'invoiced') {
        if (it.invoiced_count === 0) return false;
      }
      if (selectedCaseManager && !matchesCaseManagerFilter(it, selectedCaseManager)) return false;
      if (statusFilter !== 'all') {
        const st = stLower;
        if (statusFilter === 'disputed') {
          if (!it.is_disputed && st !== 'disputed') return false;
        } else if (statusFilter === 'unsettled') {
          if (st === 'settled' || st === 'disputed' || st === 'terminated' || it.is_disputed) return false;
        } else if (st !== statusFilter) {
          return false;
        }
      }
      if (selectedEmployer && it.company_name !== selectedEmployer) return false;
      if (hasSearch) {
        const q = searchQuery.toLowerCase();
        const invNosStr = (it.invoiced_nos || []).join(' ');
        const hay = `${it.candidate_name} ${it.candidate_ref} ${it.company_name} ${it.claim_ref} ${it.milestone_title} ${it.dispute_ref} ${it.claim_status} ${invNosStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedUninvoiced, invoiceCountFilter, selectedCaseManager, statusFilter, selectedEmployer, searchQuery]);

  // Invoice Report Data (date-filtered across all scoped items)
  const reportData = useMemo(() => {
    return scopedUninvoiced.filter(it => {
      const pDate = String(it.due_date || '').split('T')[0].split(' ')[0];
      if (reportDateFrom && (!pDate || pDate < reportDateFrom)) return false;
      if (reportDateTo && (!pDate || pDate > reportDateTo)) return false;
      if (reportBillingFilter === 'invoiced' && it.invoiced_count === 0) return false;
      if (reportBillingFilter === 'uninvoiced' && it.invoiced_count > 0) return false;
      if (selectedCaseManager && !matchesCaseManagerFilter(it, selectedCaseManager)) return false;
      if (selectedEmployer && it.company_name !== selectedEmployer) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const invNosStr = (it.invoiced_nos || []).join(' ');
        const actorsStr = (it.invoiced_list || []).map(iv => iv.created_by || '').join(' ');
        const hay = `${it.candidate_name} ${it.candidate_ref} ${it.company_name} ${it.claim_ref} ${it.milestone_title} ${invNosStr} ${actorsStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedUninvoiced, reportDateFrom, reportDateTo, reportBillingFilter, selectedCaseManager, selectedEmployer, searchQuery]);

  const reportTotals = useMemo(() => {
    return reportData.reduce((acc, it) => {
      acc.totalCount += 1;
      acc.totalAmt += Number(it.amount_bhd || 0);
      if (it.invoiced_count > 0) {
        acc.invoicedCount += 1;
        acc.invoicedAmt += Number(it.amount_bhd || 0);
      } else {
        acc.uninvoicedCount += 1;
        acc.uninvoicedAmt += Number(it.amount_bhd || 0);
      }
      return acc;
    }, { totalCount: 0, totalAmt: 0, invoicedCount: 0, invoicedAmt: 0, uninvoicedCount: 0, uninvoicedAmt: 0 });
  }, [reportData]);

  const handleExportReportExcel = () => {
    if (reportData.length === 0) {
      window.AppStore.showNotification('No records found in Invoice Report to export', 'warning');
      return;
    }
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const periodLabel = `${reportDateFrom || 'Start'} to ${reportDateTo || 'Latest'}`;
    const headers = ['Due / Claim Date', 'Claim Ref', 'Candidate Name', 'Ref No', 'Employer', 'Milestone Gate', 'Case Manager', 'Current Status', 'Billing Status', 'Times Invoiced', 'Invoice No(s)', 'Invoiced By', `Amount (${currency})`];
    const rowsHtml = reportData.map(it => {
      const invNos = (it.invoiced_nos || []).join(', ');
      const invActors = Array.from(new Set((it.invoiced_list || []).map(iv => iv.created_by).filter(Boolean))).join(', ');
      return `
        <tr>
          <td>${esc(it.due_date)}</td>
          <td>${esc(it.claim_ref)}</td>
          <td>${esc(it.candidate_name)}</td>
          <td>${esc(it.candidate_ref)}</td>
          <td>${esc(it.company_name)}</td>
          <td>${esc(it.milestone_title)}</td>
          <td>${esc(it.case_manager_name || 'System')}</td>
          <td>${esc(it.is_disputed ? 'Disputed' : (it.claim_status || 'Unsettled'))}</td>
          <td>${it.invoiced_count > 0 ? 'Invoiced' : 'Uninvoiced'}</td>
          <td>${it.invoiced_count}</td>
          <td>${esc(invNos)}</td>
          <td>${esc(invActors)}</td>
          <td style="text-align:right;mso-number-format:'0.000';">${Number(it.amount_bhd || 0).toFixed(3)}</td>
        </tr>
      `;
    }).join('') + `
      <tr style="background:#f1f5f9;font-weight:bold;">
        <td colspan="12" style="text-align:right;">TOTAL (${reportTotals.invoicedCount} Invoiced / ${reportTotals.uninvoicedCount} Uninvoiced):</td>
        <td style="text-align:right;mso-number-format:'0.000';">${reportTotals.totalAmt.toFixed(3)}</td>
      </tr>
    `;
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8" /></head>
      <body>
        <h3>Invoice Report (${esc(periodLabel)})</h3>
        <table border="1" cellspacing="0" cellpadding="4">
          <thead><tr style="background:#e2e8f0;font-weight:bold;">${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
      </html>
    `;
    const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Invoice_Report_${new Date().toISOString().split('T')[0]}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const selectedItems = useMemo(() => {
    const idSet = new Set(selectedClaimIds.map(Number));
    return filteredUninvoiced.filter(it => idSet.has(it.claim_id));
  }, [filteredUninvoiced, selectedClaimIds]);

  const selectedTotal = useMemo(() => {
    return selectedItems.reduce((sum, it) => sum + Number(it.amount_bhd || 0), 0);
  }, [selectedItems]);

  const toggleSelect = (claimId) => {
    const numId = Number(claimId);
    setSelectedClaimIds(prev => prev.includes(numId) ? prev.filter(x => x !== numId) : [...prev, numId]);
  };

  const toggleSelectAll = () => {
    if (selectedItems.length === filteredUninvoiced.length && filteredUninvoiced.length > 0) {
      setSelectedClaimIds([]);
    } else {
      setSelectedClaimIds(filteredUninvoiced.map(it => it.claim_id));
    }
  };

  const handleOpenGenerate = async () => {
    if (selectedItems.length === 0) {
      window.AppStore.showNotification('Please check at least one uninvoiced item first.', 'warning');
      return;
    }
    try {
      const res = await window.api.invoices.getNextCode();
      setInvoiceNo(res?.next_code || `INV-${new Date().getFullYear()}-001`);
    } catch (e) {
      setInvoiceNo(`INV-${new Date().getFullYear()}-001`);
    }
    const maxDue = selectedItems.reduce((acc, it) => (it.due_date && it.due_date > acc ? it.due_date : acc), '');
    setInvoiceDate(new Date().toISOString().split('T')[0]);
    setInvoiceDueDate(maxDue || new Date().toISOString().split('T')[0]);
    setInvoiceNotes('');
    setIsGenerateOpen(true);
  };

  const handleConfirmGenerate = async (e) => {
    e.preventDefault();
    if (selectedItems.length === 0) return;
    setSaving(true);
    try {
      const created = await window.api.invoices.create({
        invoice_no: invoiceNo.trim(),
        invoice_date: invoiceDate,
        due_date: invoiceDueDate,
        notes: invoiceNotes.trim(),
        items: selectedItems,
        claim_ids: selectedItems.map(it => it.claim_id),
        total_amount_bhd: selectedTotal
      });
      setIsGenerateOpen(false);
      setSelectedClaimIds([]);
      if (created && created.id && window.AppStore?.setState) {
        const prevInvoices = Array.isArray(window.AppStore.getState?.().invoices) ? window.AppStore.getState().invoices : [];
        if (!prevInvoices.some(iv => Number(iv.id) === Number(created.id))) {
          window.AppStore.setState({ invoices: [created, ...prevInvoices] });
        }
      }
      await Promise.all([
        window.AppStore.refreshData(true),
        fetchLatestInvoices(),
        fetchInvoiceLogs()
      ]);
      window.AppStore.showNotification(`Invoice ${created.invoice_no || invoiceNo} generated successfully!`, 'success');
      setActiveTab('invoices');
    } catch (err) {
      window.AppStore.showNotification('Failed to generate invoice: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (inv) => {
    try {
      await window.api.invoices.update(inv.id, { status: 'paid' });
      await Promise.all([
        window.AppStore.refreshData(true),
        fetchLatestInvoices(),
        fetchInvoiceLogs()
      ]);
      window.AppStore.showNotification(`Invoice ${inv.invoice_no} marked as Paid.`, 'success');
    } catch (err) {
      window.AppStore.showNotification('Error updating invoice: ' + err.message, 'error');
    }
  };

  const handleDeleteInvoice = async (inv) => {
    const swal = window.Swal || window.swal;
    if (swal) {
      const res = await swal.fire({
        title: 'Delete Invoice?',
        text: `Remove ${inv.invoice_no}? Linked claims will return to Monthly Uninvoiced.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'Yes, Delete'
      });
      if (!res.isConfirmed) return;
    }
    try {
      await window.api.invoices.delete(inv.id);
      await Promise.all([
        window.AppStore.refreshData(true),
        fetchLatestInvoices(),
        fetchInvoiceLogs()
      ]);
      window.AppStore.showNotification(`Invoice ${inv.invoice_no} deleted.`, 'info');
    } catch (err) {
      window.AppStore.showNotification('Error deleting invoice: ' + err.message, 'error');
    }
  };

  const handlePrintInvoice = async (inv) => {
    try {
      await window.api.invoices.update(inv.id, { increment_count: true });
      fetchLatestInvoices();
      fetchInvoiceLogs();
      window.AppStore.refreshData(true);
    } catch (e) {}
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      window.print();
      return;
    }
    const rowsHtml = (inv.items || []).map((it, idx) => `
      <tr>
        <td style="padding:8px;border:1px solid #cbd5e1;">${idx + 1}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;"><strong>${it.candidate_name || ''}</strong></td>
        <td style="padding:8px;border:1px solid #cbd5e1;font-family:monospace;">${it.candidate_ref || ''}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;">${it.company_name || ''}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;">${it.milestone_title || ''} (${it.claim_ref || ''})</td>
        <td style="padding:8px;border:1px solid #cbd5e1;">${it.due_date ? (window.formatAppDate ? window.formatAppDate(it.due_date) : it.due_date) : ''}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-weight:700;">${currency} ${Number(it.amount_bhd || 0).toFixed(3)}</td>
      </tr>
    `).join('');

    win.document.write(`
      <html><head><title>Invoice ${inv.invoice_no}</title></head>
      <body style="font-family:Arial,sans-serif;padding:30px;color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1e293b;padding-bottom:14px;margin-bottom:20px;">
          <div>
            <h2 style="margin:0;">TAX INVOICE</h2>
            <div style="font-size:13px;color:#475569;margin-top:4px;">${settings.app_name || 'Placement & Claims Management Portal'}</div>
          </div>
          <div style="text-align:right;font-size:13px;">
            <div><strong>Invoice No:</strong> ${inv.invoice_no}</div>
            <div><strong>Invoice Date:</strong> ${window.formatAppDate ? window.formatAppDate(inv.invoice_date) : inv.invoice_date}</div>
            <div><strong>Due Date:</strong> ${window.formatAppDate ? window.formatAppDate(inv.due_date || inv.invoice_date) : (inv.due_date || inv.invoice_date)}</div>
            <div><strong>Status:</strong> ${(inv.status || 'issued').toUpperCase()}</div>
          </div>
        </div>
        <div style="margin-bottom:16px;font-size:14px;">
          <strong>Bill To (Employer):</strong> ${inv.company_name || 'Employer'}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">#</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Candidate Name</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Ref No</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Employer</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Description</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Due Date</th>
              <th style="padding:8px;border:1px solid #cbd5e1;text-align:right;">Amount (${currency})</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot>
            <tr>
              <td colspan="6" style="padding:10px;border:1px solid #cbd5e1;text-align:right;font-weight:800;">TOTAL AMOUNT</td>
              <td style="padding:10px;border:1px solid #cbd5e1;text-align:right;font-weight:800;font-size:15px;">${currency} ${Number(inv.total_amount_bhd || 0).toFixed(3)}</td>
            </tr>
          </tfoot>
        </table>
        ${inv.notes ? `<div style="font-size:13px;color:#475569;"><strong>Notes:</strong> ${inv.notes}</div>` : ''}
        <script>window.onload = function(){ window.print(); };</script>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '0.85rem' }}>
        <div className="page-title-group">
          <h1>🧾 Invoices & Monthly Uninvoiced Billing</h1>
          <p className="page-subtitle">
            Review monthly uninvoiced due claims by candidate, ref no, employer &amp; amount, check items, and generate invoices
          </p>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {activeTab === 'report' ? (
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleExportReportExcel}
              >
                📥 Export Excel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setActiveTab('uninvoiced')}
              >
                🧾 Go to Generate Invoice
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setActiveTab('report')}
              >
                📊 Invoice Report
              </button>
              {activeTab === 'uninvoiced' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={selectedItems.length === 0}
                  onClick={handleOpenGenerate}
                >
                  🧾 Generate Invoice ({selectedItems.length})
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Case Manager Scope Switcher: My View vs Global View */}
      {!isAdminOrSuper && (
        <div
          className="card"
          style={{
            padding: '0.5rem 0.85rem',
            marginBottom: '0.75rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
            background: 'var(--bg-secondary)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>View Scope:</span>
            <div style={{ display: 'inline-flex', background: 'var(--bg-tertiary)', border: '1px solid var(--border-light)', borderRadius: '999px', padding: '3px', gap: '3px' }}>
              <button
                type="button"
                className={`btn btn-sm ${scopeFilter === 'mine' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ borderRadius: '999px', fontSize: '0.78rem', fontWeight: 700, padding: '0.28rem 0.8rem' }}
                onClick={() => handleScopeChange('mine')}
              >
                👤 My View ({activeTab === 'invoices' ? (invoices || []).filter(isMineInvoice).length : uninvoicedItems.filter(isMineItem).length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${scopeFilter === 'global' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ borderRadius: '999px', fontSize: '0.78rem', fontWeight: 700, padding: '0.28rem 0.8rem' }}
                onClick={() => handleScopeChange('global')}
              >
                🌐 Global View ({activeTab === 'invoices' ? (invoices || []).length : uninvoicedItems.length})
              </button>
            </div>
          </div>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {scopeFilter === 'mine' ? 'Showing items assigned to you' : 'Showing all items across all case managers'}
          </span>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'uninvoiced' ? 'btn-primary' : 'btn-outline'}`}
          style={{ borderRadius: 'var(--radius-full)', padding: '0.35rem 0.9rem', fontSize: '0.82rem', fontWeight: 700 }}
          onClick={() => setActiveTab('uninvoiced')}
        >
          ⏳ Monthly Uninvoiced ({scopedUninvoiced.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'invoices' ? 'btn-primary' : 'btn-outline'}`}
          style={{ borderRadius: 'var(--radius-full)', padding: '0.35rem 0.9rem', fontSize: '0.82rem', fontWeight: 700 }}
          onClick={() => setActiveTab('invoices')}
        >
          🧾 Generated Invoices ({scopedInvoices.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'logs' ? 'btn-primary' : 'btn-outline'}`}
          style={{ borderRadius: 'var(--radius-full)', padding: '0.35rem 0.9rem', fontSize: '0.82rem', fontWeight: 700 }}
          onClick={() => setActiveTab('logs')}
        >
          📜 Invoice Log ({invoiceLogs.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'report' ? 'btn-primary' : 'btn-outline'}`}
          style={{ borderRadius: 'var(--radius-full)', padding: '0.35rem 0.9rem', fontSize: '0.82rem', fontWeight: 700 }}
          onClick={() => setActiveTab('report')}
        >
          📊 Invoice Report ({reportData.length})
        </button>
      </div>

      {activeTab === 'uninvoiced' ? (
        <div>
          {/* Filters */}
          <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>🧾 Billing:</span>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '150px', width: 'auto' }}
                  value={invoiceCountFilter}
                  onChange={e => setInvoiceCountFilter(e.target.value)}
                >
                  <option value="uninvoiced">Uninvoiced (0x)</option>
                  <option value="unpaid">Unpaid (Incl. Invoiced)</option>
                  <option value="invoiced">Invoiced (1x+)</option>
                  <option value="all">All Items</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>🏷️ Status:</span>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '140px', width: 'auto' }}
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  <option value="unsettled">⏳ Unsettled</option>
                  <option value="settled">✓ Settled</option>
                  <option value="disputed">⚠️ Disputed</option>
                  <option value="terminated">⛔ Terminated</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>👔 Case Manager:</span>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '155px', width: 'auto' }}
                  value={selectedCaseManager}
                  onChange={e => setSelectedCaseManager(e.target.value)}
                >
                  <option value="">All Case Managers</option>
                  {(caseManagers || []).map(cm => (
                    <option key={cm.id || cm.username} value={cm.case_manager_code || cm.full_name}>
                      {cm.full_name} ({cm.case_manager_code || 'CM'})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>🏢 Employer:</span>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '170px', width: 'auto' }}
                  value={selectedEmployer}
                  onChange={e => setSelectedEmployer(e.target.value)}
                >
                  <option value="">All Employers</option>
                  {employersList.map(emp => <option key={emp} value={emp}>{emp}</option>)}
                </select>
              </div>

              <input
                type="text"
                className="input-control"
                style={{ width: '240px', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}
                placeholder="🔍 Search Candidate, Ref No, Employer..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Selected: <strong>{selectedItems.length}</strong> &bull; Total: <strong style={{ color: 'var(--primary)' }}>{currency} {selectedTotal.toFixed(3)}</strong>
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={selectedItems.length === 0}
                onClick={handleOpenGenerate}
              >
                🧾 Generate Invoice
              </button>
            </div>
          </div>

          {/* Uninvoiced Table */}
          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                  <th style={{ padding: '0.65rem 0.75rem', width: '40px' }}>
                    <input
                      type="checkbox"
                      checked={filteredUninvoiced.length > 0 && selectedItems.length === filteredUninvoiced.length}
                      onChange={toggleSelectAll}
                      title="Select all"
                    />
                  </th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Due Date</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Candidate Name</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Ref No</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Employer</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Milestone / Claim Ref</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Current Status</th>
                  <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Times Invoiced</th>
                  <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Amount ({currency})</th>
                </tr>
              </thead>
              <tbody>
                {filteredUninvoiced.length > 0 ? filteredUninvoiced.map(it => {
                  const checked = selectedClaimIds.includes(it.claim_id);
                  return (
                    <tr
                      key={it.claim_id}
                      style={{
                        borderTop: '1px solid var(--border-light)',
                        background: checked ? 'rgba(37, 99, 235, 0.05)' : 'transparent',
                        cursor: 'pointer'
                      }}
                      onClick={() => toggleSelect(it.claim_id)}
                    >
                      <td style={{ padding: '0.6rem 0.75rem' }} onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(it.claim_id)}
                        />
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontWeight: 600 }}>
                        {window.formatAppDate ? window.formatAppDate(it.due_date) : it.due_date}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontWeight: 700 }}>
                        {it.candidate_name}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--primary)' }}>
                        {it.candidate_ref}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        {it.company_name}
                        {it.employer_cr && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>CR: {it.employer_cr}</div>}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <span className="badge badge-info" style={{ fontSize: '0.72rem' }}>{it.milestone_title}</span>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{it.claim_ref}</div>
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        {(() => {
                          const st = String(it.claim_status || 'unsettled').toLowerCase();
                          const isDisp = it.is_disputed || st === 'disputed';
                          const badgeCls = st === 'settled' ? 'badge-success'
                            : isDisp ? 'badge-danger'
                            : st === 'terminated' ? 'badge-neutral'
                            : st === 'submitted' ? 'badge-info'
                            : 'badge-warning';
                          const label = st === 'settled' ? '✓ Settled'
                            : isDisp ? `⚠️ Disputed${it.dispute_ref ? ` (${it.dispute_ref})` : ''}`
                            : st === 'terminated' ? '⛔ Terminated'
                            : st === 'submitted' ? '📋 Submitted'
                            : '⏳ Unsettled';
                          return (
                            <div>
                              <span
                                className={`badge ${badgeCls}`}
                                style={{ fontSize: '0.72rem', fontWeight: 700 }}
                                title={it.dispute_reason || label}
                              >
                                {label}
                              </span>
                              {isDisp && it.dispute_reason && (
                                <div style={{ fontSize: '0.7rem', color: 'var(--danger)', marginTop: '2px' }}>
                                  {it.dispute_reason}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          className={`badge ${it.invoiced_count > 0 ? 'badge-info' : 'badge-neutral'}`}
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            fontFamily: 'var(--font-mono)',
                            border: 'none',
                            cursor: it.invoiced_count > 0 ? 'pointer' : 'default'
                          }}
                          title={it.invoiced_nos?.length ? `Click to view who invoiced: ${it.invoiced_nos.join(', ')}` : 'Not invoiced yet'}
                          onClick={() => {
                            if (it.invoiced_count > 0) setClaimHistoryItem(it);
                          }}
                        >
                          {it.invoiced_count}x {it.invoiced_count > 0 ? '▾' : ''}
                        </button>
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>
                        {Number(it.amount_bhd || 0).toFixed(3)}
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No uninvoiced due items found for the selected criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'invoices' ? (
        /* Generated Invoices List */
        <div>
          <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>👔 Case Manager:</span>
              <select
                className="select-control"
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '155px', width: 'auto' }}
                value={selectedCaseManager}
                onChange={e => setSelectedCaseManager(e.target.value)}
              >
                <option value="">All Case Managers</option>
                {(caseManagers || []).map(cm => (
                  <option key={cm.id || cm.username} value={cm.case_manager_code || cm.full_name}>
                    {cm.full_name} ({cm.case_manager_code || 'CM'})
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              className="input-control"
              style={{ width: '250px', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}
              placeholder="🔍 Search Invoice No, Candidate, Ref..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 0.75rem' }}>Invoice No</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Invoice / Due Date</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Employer</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Candidate(s) &amp; Ref No</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Amount ({currency})</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Times Generated</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Generated By</th>
                <th style={{ padding: '0.65rem 0.75rem' }}>Status</th>
                <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.length > 0 ? filteredInvoices.map(inv => (
                <tr key={inv.id} style={{ borderTop: '1px solid var(--border-light)' }}>
                  <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--primary)' }}>
                    {inv.invoice_no}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem' }}>
                    <div>Inv: {window.formatAppDate ? window.formatAppDate(inv.invoice_date) : inv.invoice_date}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Due: {window.formatAppDate ? window.formatAppDate(inv.due_date || inv.invoice_date) : (inv.due_date || inv.invoice_date)}
                    </div>
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700 }}>
                    {inv.company_name}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem' }}>
                    {(inv.items || []).map((it, idx) => (
                      <div key={idx} style={{ fontSize: '0.76rem' }}>
                        <strong>{it.candidate_name}</strong> <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>({it.candidate_ref})</span> — {currency} {Number(it.amount_bhd || 0).toFixed(3)}
                      </div>
                    ))}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--success)' }}>
                    {Number(inv.total_amount_bhd || 0).toFixed(3)}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                    <span className="badge badge-info" style={{ fontSize: '0.72rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                      {inv.generation_count || 1}x
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.8rem' }}>{inv.created_by || 'System'}</div>
                    {inv.created_at && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {window.formatAppDate ? window.formatAppDate(inv.created_at) : inv.created_at}{String(inv.created_at).includes(' ') ? ` ${String(inv.created_at).split(' ')[1]}` : ''}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem' }}>
                    <span className={`badge ${inv.status === 'paid' ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: '0.72rem', textTransform: 'uppercase' }}>
                      {inv.status || 'issued'}
                    </span>
                  </td>
                  <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                    <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setViewInvoice(inv)} title="View Invoice">
                        👁️ View
                      </button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handlePrintInvoice(inv)} title="Print Invoice">
                        🖨️
                      </button>
                      {inv.status !== 'paid' && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => handleMarkPaid(inv)} title="Mark Paid">
                          ✓ Paid
                        </button>
                      )}
                      <button type="button" className="btn btn-outline btn-sm" style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={() => handleDeleteInvoice(inv)} title="Delete Invoice">
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="9" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No invoices generated yet. Select uninvoiced items in the Monthly Uninvoiced tab to generate an invoice.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      ) : activeTab === 'logs' ? (
        /* Invoice Activity Log Tab */
        <div>
          <div className="card" style={{ padding: '0.75rem', marginBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="select-control"
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.8rem', minWidth: '175px', width: 'auto' }}
                value={logActionFilter}
                onChange={e => setLogActionFilter(e.target.value)}
              >
                <option value="all">All Invoice Actions</option>
                <option value="INVOICE_GENERATED">Generated</option>
                <option value="INVOICE_PRINTED">Printed / Re-generated</option>
                <option value="INVOICE_PAID">Marked Paid</option>
                <option value="INVOICE_UPDATED">Updated</option>
                <option value="INVOICE_DELETED">Deleted</option>
              </select>
              <input
                type="text"
                className="input-control"
                style={{ width: '290px', padding: '0.3rem 0.65rem', fontSize: '0.8rem' }}
                placeholder="🔍 Search Invoice No, User, Candidate, Claim..."
                value={logSearch}
                onChange={e => setLogSearch(e.target.value)}
              />
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={fetchInvoiceLogs} disabled={logsLoading}>
              {logsLoading ? 'Refreshing...' : '🔄 Refresh Log'}
            </button>
          </div>
          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                  <th style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>Date &amp; Time</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Action</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Invoice No</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Performed By</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {logsLoading ? (
                  <tr>
                    <td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      Loading invoice activity log...
                    </td>
                  </tr>
                ) : filteredLogs.length > 0 ? filteredLogs.map(log => {
                  const act = String(log.action || '').toUpperCase();
                  const badgeClass = act === 'INVOICE_GENERATED' ? 'badge-primary'
                    : act === 'INVOICE_PRINTED' ? 'badge-info'
                    : act === 'INVOICE_PAID' ? 'badge-success'
                    : act === 'INVOICE_DELETED' ? 'badge-danger'
                    : 'badge-neutral';
                  const matchedInv = (invoices || []).find(iv => String(iv.invoice_no) === String(log.entity_ref) || Number(iv.id) === Number(log.entity_id));
                  return (
                    <tr key={log.id} style={{ borderTop: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '0.6rem 0.75rem', whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                        <div><strong>{window.formatAppDate ? window.formatAppDate(log.created_at) : log.created_at}</strong></div>
                        {log.created_at && String(log.created_at).includes(' ') && (
                          <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem', fontFamily: 'var(--font-mono)' }}>
                            {String(log.created_at).split(' ')[1]}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <span className={`badge ${badgeClass}`} style={{ fontSize: '0.7rem', fontWeight: 700 }}>
                          {act.replace('INVOICE_', '')}
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 800 }}>
                        {matchedInv ? (
                          <button
                            type="button"
                            className="btn-link"
                            style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary)', fontWeight: 800, cursor: 'pointer', fontFamily: 'var(--font-mono)' }}
                            onClick={() => setViewInvoice(matchedInv)}
                            title="View Invoice Details"
                          >
                            {log.entity_ref}
                          </button>
                        ) : (
                          <span>{log.entity_ref || '—'}</span>
                        )}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <div style={{ fontWeight: 700 }}>{log.user_full_name || log.username || 'System'}</div>
                        {log.role && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{log.role}</div>
                        )}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', lineHeight: 1.45 }}>
                        {log.details}
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No invoice log entries found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Invoice Report Tab (with Date / Month Filtering & Excel Export) */
        <div>
          <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '0.76rem', marginBottom: '3px' }}>📅 Month &amp; Year</label>
                <input
                  type="month"
                  className="input-control"
                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.8rem', width: '155px' }}
                  value={reportMonth}
                  onChange={e => handleReportMonthChange(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '0.76rem', marginBottom: '3px' }}>From Date</label>
                <input
                  type="date"
                  className="input-control"
                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.8rem', width: '138px' }}
                  value={reportDateFrom}
                  onChange={e => { setReportMonth(''); setReportDateFrom(e.target.value); }}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '0.76rem', marginBottom: '3px' }}>To Date</label>
                <input
                  type="date"
                  className="input-control"
                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.8rem', width: '138px' }}
                  value={reportDateTo}
                  onChange={e => { setReportMonth(''); setReportDateTo(e.target.value); }}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '0.76rem', marginBottom: '3px' }}>🧾 Billing</label>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', minWidth: '150px', width: 'auto' }}
                  value={reportBillingFilter}
                  onChange={e => setReportBillingFilter(e.target.value)}
                >
                  <option value="all">All (Invoiced &amp; Uninvoiced)</option>
                  <option value="invoiced">✓ Invoiced Only</option>
                  <option value="uninvoiced">⏳ Uninvoiced Only</option>
                </select>
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '0.76rem', marginBottom: '3px' }}>👔 Case Manager</label>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', minWidth: '155px', width: 'auto' }}
                  value={selectedCaseManager}
                  onChange={e => setSelectedCaseManager(e.target.value)}
                >
                  <option value="">All Case Managers</option>
                  {(caseManagers || []).map(cm => (
                    <option key={cm.id || cm.username} value={cm.case_manager_code || cm.full_name}>
                      {cm.full_name} ({cm.case_manager_code || 'CM'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '0.76rem', marginBottom: '3px' }}>🏢 Employer</label>
                <select
                  className="select-control"
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', minWidth: '165px', width: 'auto' }}
                  value={selectedEmployer}
                  onChange={e => setSelectedEmployer(e.target.value)}
                >
                  <option value="">All Employers</option>
                  {employersList.map(emp => <option key={emp} value={emp}>{emp}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label" style={{ fontWeight: 700, fontSize: '0.76rem', marginBottom: '3px' }}>Search</label>
                <input
                  type="text"
                  className="input-control"
                  style={{ width: '215px', padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
                  placeholder="🔍 Candidate, Ref, Invoice No..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setReportMonth(defaultRepMonth);
                  setReportDateFrom(defaultRepStart);
                  setReportDateTo(defaultRepEnd);
                  setReportBillingFilter('all');
                  setSelectedCaseManager('');
                  setSelectedEmployer('');
                  setSearchQuery('');
                }}
              >
                ↺ Reset
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={handleExportReportExcel}>
                📥 Export Excel
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('uninvoiced')}>
                🧾 Generate Invoice
              </button>
            </div>
          </div>

          <div className="card" style={{ padding: '0.75rem 1rem', marginBottom: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '1.25rem', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.84rem' }}>
              <span>Total Claims: <strong>{reportTotals.totalCount}</strong></span>
              <span>Invoiced: <strong style={{ color: 'var(--success)', fontFamily: 'var(--font-mono)' }}>{reportTotals.invoicedCount} ({currency} {reportTotals.invoicedAmt.toFixed(3)})</strong></span>
              <span>Uninvoiced: <strong style={{ color: 'var(--warning)', fontFamily: 'var(--font-mono)' }}>{reportTotals.uninvoicedCount} ({currency} {reportTotals.uninvoicedAmt.toFixed(3)})</strong></span>
            </div>
            <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--primary)', fontFamily: 'var(--font-mono)' }}>
              Report Total: {currency} {reportTotals.totalAmt.toFixed(3)}
            </div>
          </div>

          <div className="card" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Due / Claim Date</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Claim Ref</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Candidate &amp; Ref No</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Employer</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Milestone Gate</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Current Status</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Billing Status</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Invoice No(s)</th>
                  <th style={{ padding: '0.65rem 0.75rem' }}>Invoiced By</th>
                  <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Amount ({currency})</th>
                </tr>
              </thead>
              <tbody>
                {reportData.length > 0 ? reportData.map(it => {
                  const st = String(it.claim_status || 'unsettled').toLowerCase();
                  const isDisp = it.is_disputed || st === 'disputed';
                  const stBadge = st === 'settled' ? 'badge-success' : isDisp ? 'badge-danger' : st === 'terminated' ? 'badge-neutral' : 'badge-warning';
                  const stLabel = st === 'settled' ? '✓ Settled' : isDisp ? '⚠️ Disputed' : st === 'terminated' ? '⛔ Terminated' : '⏳ Unsettled';
                  const invActors = Array.from(new Set((it.invoiced_list || []).map(iv => iv.created_by).filter(Boolean))).join(', ');
                  return (
                    <tr key={it.claim_id} style={{ borderTop: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '0.6rem 0.75rem', whiteSpace: 'nowrap', fontWeight: 600 }}>
                        {window.formatAppDate ? window.formatAppDate(it.due_date) : it.due_date}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--primary)' }}>
                        {it.claim_ref}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <div style={{ fontWeight: 700 }}>{it.candidate_name}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{it.candidate_ref}</div>
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>{it.company_name}</td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <span className="badge badge-info" style={{ fontSize: '0.72rem' }}>{it.milestone_title}</span>
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <span className={`badge ${stBadge}`} style={{ fontSize: '0.72rem', fontWeight: 700 }}>{stLabel}</span>
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        {it.invoiced_count > 0 ? (
                          <button
                            type="button"
                            className="badge badge-success"
                            style={{ fontSize: '0.72rem', fontWeight: 700, border: 'none', cursor: 'pointer' }}
                            onClick={() => setClaimHistoryItem(it)}
                          >
                            ✓ Invoiced ({it.invoiced_count}x)
                          </button>
                        ) : (
                          <span className="badge badge-warning" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                            ⏳ Uninvoiced (0x)
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontFamily: 'var(--font-mono)', fontSize: '0.76rem', color: 'var(--primary)', fontWeight: 700 }}>
                        {(it.invoiced_nos || []).join(', ') || '—'}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', fontSize: '0.78rem', fontWeight: 600 }}>
                        {invActors || '—'}
                      </td>
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>
                        {Number(it.amount_bhd || 0).toFixed(3)}
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan="10" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No claims found for the selected period and filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Generate Invoice Confirmation Modal */}
      {isGenerateOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '760px', width: '95vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <h2 className="modal-title">🧾 Generate Invoice</h2>
              <button className="modal-close-btn" onClick={() => setIsGenerateOpen(false)}>✕</button>
            </div>
            <form onSubmit={handleConfirmGenerate}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Invoice No *</label>
                    <input type="text" className="input-control" value={invoiceNo} onChange={e => setInvoiceNo(e.target.value)} required />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Invoice Date *</label>
                    <input type="date" className="input-control" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} required />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Due Date *</label>
                    <input type="date" className="input-control" value={invoiceDueDate} onChange={e => setInvoiceDueDate(e.target.value)} required />
                  </div>
                </div>

                <div style={{ border: '1px solid var(--border-light)', borderRadius: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <thead style={{ background: 'var(--bg-tertiary)' }}>
                      <tr>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Candidate</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Ref No</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Employer</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'left' }}>Due Date</th>
                        <th style={{ padding: '0.45rem 0.6rem', textAlign: 'right' }}>Amount ({currency})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedItems.map(it => (
                        <tr key={it.claim_id} style={{ borderTop: '1px solid var(--border-light)' }}>
                          <td style={{ padding: '0.45rem 0.6rem', fontWeight: 700 }}>{it.candidate_name}</td>
                          <td style={{ padding: '0.45rem 0.6rem', fontFamily: 'var(--font-mono)' }}>{it.candidate_ref}</td>
                          <td style={{ padding: '0.45rem 0.6rem' }}>{it.company_name}</td>
                          <td style={{ padding: '0.45rem 0.6rem' }}>{window.formatAppDate ? window.formatAppDate(it.due_date) : it.due_date}</td>
                          <td style={{ padding: '0.45rem 0.6rem', textAlign: 'right', fontWeight: 700 }}>{Number(it.amount_bhd).toFixed(3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: '1rem', fontWeight: 800 }}>
                  Total Invoice Amount: <span style={{ marginLeft: '0.5rem', color: 'var(--primary)' }}>{currency} {selectedTotal.toFixed(3)}</span>
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Notes (Optional)</label>
                  <textarea className="input-control" rows="2" value={invoiceNotes} onChange={e => setInvoiceNotes(e.target.value)} placeholder="Billing remarks..." />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-outline" onClick={() => setIsGenerateOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Generating...' : '✓ Confirm & Generate Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Invoice Modal */}
      {viewInvoice && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '760px', width: '95vw', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">🧾 Invoice {viewInvoice.invoice_no}</h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Employer: <strong>{viewInvoice.company_name}</strong> &bull; Date: {window.formatAppDate ? window.formatAppDate(viewInvoice.invoice_date) : viewInvoice.invoice_date} &bull; Due: {window.formatAppDate ? window.formatAppDate(viewInvoice.due_date || viewInvoice.invoice_date) : (viewInvoice.due_date || viewInvoice.invoice_date)} &bull; Generated By: <strong>{viewInvoice.created_by || 'System'}</strong>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setViewInvoice(null)}>✕</button>
            </div>
            <div className="modal-body">
              <table className="data-table" style={{ width: '100%', fontSize: '0.82rem', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-tertiary)' }}>
                    <th style={{ padding: '0.5rem' }}>Candidate</th>
                    <th style={{ padding: '0.5rem' }}>Ref No</th>
                    <th style={{ padding: '0.5rem' }}>Employer</th>
                    <th style={{ padding: '0.5rem' }}>Due Date</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right' }}>Amount ({currency})</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewInvoice.items || []).map((it, idx) => (
                    <tr key={idx} style={{ borderTop: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '0.5rem', fontWeight: 700 }}>{it.candidate_name}</td>
                      <td style={{ padding: '0.5rem', fontFamily: 'var(--font-mono)' }}>{it.candidate_ref}</td>
                      <td style={{ padding: '0.5rem' }}>{it.company_name}</td>
                      <td style={{ padding: '0.5rem' }}>{window.formatAppDate ? window.formatAppDate(it.due_date) : it.due_date}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700 }}>{Number(it.amount_bhd || 0).toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ textAlign: 'right', fontWeight: 800, fontSize: '1rem', marginTop: '0.85rem' }}>
                Total: {currency} {Number(viewInvoice.total_amount_bhd || 0).toFixed(3)}
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-outline" onClick={() => handlePrintInvoice(viewInvoice)}>🖨️ Print</button>
              <button type="button" className="btn btn-primary" onClick={() => setViewInvoice(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
      {/* Claim Invoice History Modal */}
      {claimHistoryItem && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '720px', width: '95vw', maxHeight: '85vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">📜 Invoice History — {claimHistoryItem.claim_ref}</h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Candidate: <strong>{claimHistoryItem.candidate_name}</strong> ({claimHistoryItem.candidate_ref}) &bull; Employer: <strong>{claimHistoryItem.company_name}</strong>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setClaimHistoryItem(null)}>✕</button>
            </div>
            <div className="modal-body">
              <table className="data-table" style={{ width: '100%', fontSize: '0.82rem', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-tertiary)', textAlign: 'left' }}>
                    <th style={{ padding: '0.5rem' }}>Invoice No</th>
                    <th style={{ padding: '0.5rem' }}>Invoice Date</th>
                    <th style={{ padding: '0.5rem' }}>Generated By</th>
                    <th style={{ padding: '0.5rem', textAlign: 'center' }}>Prints</th>
                    <th style={{ padding: '0.5rem' }}>Status</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right' }}>Total ({currency})</th>
                    <th style={{ padding: '0.5rem', textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(claimHistoryItem.invoiced_list || []).map(inv => (
                    <tr key={inv.id} style={{ borderTop: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '0.5rem', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--primary)' }}>
                        {inv.invoice_no}
                      </td>
                      <td style={{ padding: '0.5rem' }}>{window.formatAppDate ? window.formatAppDate(inv.invoice_date) : inv.invoice_date}</td>
                      <td style={{ padding: '0.5rem' }}>
                        <div style={{ fontWeight: 700 }}>{inv.created_by || 'System'}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {inv.created_at ? `${window.formatAppDate ? window.formatAppDate(inv.created_at) : inv.created_at}${String(inv.created_at).includes(' ') ? ' ' + String(inv.created_at).split(' ')[1] : ''}` : ''}
                        </div>
                      </td>
                      <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                        <span className="badge badge-info">{inv.generation_count || 1}x</span>
                      </td>
                      <td style={{ padding: '0.5rem' }}>
                        <span className={`badge ${inv.status === 'paid' ? 'badge-success' : 'badge-warning'}`} style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                          {inv.status || 'issued'}
                        </span>
                      </td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700 }}>
                        {Number(inv.total_amount_bhd || 0).toFixed(3)}
                      </td>
                      <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setClaimHistoryItem(null);
                            setViewInvoice(inv);
                          }}
                        >
                          👁️ View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setLogSearch(claimHistoryItem.claim_ref || claimHistoryItem.candidate_ref || '');
                  setClaimHistoryItem(null);
                  setActiveTab('logs');
                }}
              >
                📜 View Full Audit Log
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setClaimHistoryItem(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

window.InvoicesView = InvoicesView;
